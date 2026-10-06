import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  parsePutAgentSettingsRequest,
  parsePublishPolicyRequest,
  parseEvaluateGovernanceRequest,
} from '../../packages/contracts/src/governance.ts';
import { INVOICE_GOVERNANCE_VALUES_SCHEMA } from './fixtures/historical-invoice/governance-values.ts';
import { settingsValues, financialFacts } from './governance-settings.fixture.ts';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const values = () => settingsValues({ ids: { tenantA: ID, installationA: ID } } as GovernanceStack);
const request = () => ({
  installationId: ID,
  settingsKey: 'invoice',
  schemaKey: 'invoice.processor.v1',
  expectedVersion: 0,
  values: values(),
});
describe('strict governance contracts', () => {
  it('accepts meaningful settings fields and preserves decimal strings', () => {
    const p = parsePutAgentSettingsRequest(request());
    expect(p.values).toEqual(values());
  });
  it('rejects malformed envelopes and leaves registered value semantics to the database', () => {
    for (const mutate of [
      (r: Record<string, unknown>) => {
        r['values'] = null;
      },
      (r: Record<string, unknown>) => {
        r['schemaKey'] = 'invalid/key';
      },
      (r: Record<string, unknown>) => {
        r['apiKey'] = 'secret';
      },
      (r: Record<string, unknown>) => {
        r['expectedVersion'] = null;
      },
    ]) {
      const r = request();
      mutate(r);
      expect(() => parsePutAgentSettingsRequest(r)).toThrow();
    }
    const r = request();
    delete (r.values.discovery as unknown as Record<string, unknown>)['poll_interval_seconds'];
    expect(parsePutAgentSettingsRequest(r).values).toEqual(r.values);
    const nested = request();
    (nested.values.financial as unknown as Record<string, unknown>)['browser_path'] = 'C:/profile';
    expect(parsePutAgentSettingsRequest(nested).values).toEqual(nested.values);
    expect(() =>
      parsePutAgentSettingsRequest({ ...request(), values: { text: 'x'.repeat(65536) } }),
    ).toThrow();
  });
  it('accepts bounded registration references and rejects submitted executable policy fields', () => {
    for (const key of ['invalid/key', 'x', 'x'.repeat(97)])
      expect(() =>
        parsePublishPolicyRequest({
          installationId: ID,
          policyKey: 'custom',
          evaluatorKey: key,
          evaluatorVersion: 1,
          enforcementPoint: 'financial.prepare',
          parameters: {},
        }),
      ).toThrow();
    expect(
      parsePublishPolicyRequest({
        installationId: ID,
        policyKey: 'custom',
        evaluatorKey: 'invoice.match.v1',
        evaluatorVersion: 2,
        enforcementPoint: 'financial.prepare',
        parameters: {},
      }).evaluatorVersion,
    ).toBe(2);
    expect(() =>
      parsePublishPolicyRequest({
        installationId: ID,
        policyKey: 'custom',
        evaluatorKey: 'reference.policy.v1',
        evaluatorVersion: 1,
        enforcementPoint: 'reference.create',
        parameters: {},
        sql: 'SELECT 1',
      }),
    ).toThrow();
  });
  it('binds evaluations to input and evidence commitments and rejects caller outcomes', () => {
    const r = {
      generation: 1,
      enforcementPoint: 'financial.prepare',
      inputArtifactId: ID,
      inputSha256: 'a'.repeat(64),
      evidenceArtifactId: ID,
      evidenceSha256: 'b'.repeat(64),
      facts: financialFacts(),
    };
    expect(parseEvaluateGovernanceRequest(r).facts).toEqual(financialFacts());
    expect(() => parseEvaluateGovernanceRequest({ ...r, outcome: 'allowed' })).toThrow();
  });
  it('SQL, documented JSON and typed schema remain identical', () => {
    const schema = JSON.parse(
      readFileSync(
        new URL('../../contracts/governance/invoice.processor.v1.schema.json', import.meta.url),
        'utf8',
      ),
    );
    expect(schema).toEqual(INVOICE_GOVERNANCE_VALUES_SCHEMA);
    const sql = readFileSync(
      new URL('../../migrations/core/000147__agent_settings_contracts.sql', import.meta.url),
      'utf8',
    );
    expect(sql).toContain('$schema$' + JSON.stringify(schema) + '$schema$');
  });
});
