import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  GRAPH_REACHABILITY_GRANTS_AUTHORITY,
  HTTP_OPERATIONS,
  parseAcceptCaseIntakeRequest,
  parseCreateCaseStartTemplateRequest,
  parseQuarantineCaseIntakeRequest,
  parseRecordResolutionCandidateRequest,
  parseResolveCaseIntakeRequest,
} from '../../packages/contracts/src/index.ts';
import { AgentDbClient } from '../../packages/sdk/src/generated.ts';
import { resolveHttpAuthClass } from '../../services/api/src/auth-catalog.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

function productionSources(root: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) files.push(...productionSources(path));
    else if (path.endsWith('.ts') || path.endsWith('.sql')) files.push(path);
  }
  return files;
}

describe('WS2 intake and graph contracts', () => {
  it('parses strict intake commitments without caller identity', () => {
    const artifactId = randomUUID();
    const parsed = parseAcceptCaseIntakeRequest({
      source: 'api',
      externalEventId: 'evt-1',
      artifactId,
      artifact: {
        sha256: 'a'.repeat(64),
        byteLength: 12,
        mediaType: 'application/json',
        classification: 'internal',
      },
      sourceType: 'api.upload',
      sourceMetadata: { channel: 'api' },
    });
    expect(parsed.artifactId).toBe(artifactId);
    const withoutMetadata = parseAcceptCaseIntakeRequest({
      ...parsed,
      sourceMetadata: undefined,
    });
    expect(withoutMetadata.sourceMetadata).toEqual({});
    expect(() =>
      parseAcceptCaseIntakeRequest({
        ...parsed,
        tenantId: randomUUID(),
      }),
    ).toThrow('tenant_scope_violation');
    expect(() =>
      parseAcceptCaseIntakeRequest({
        ...parsed,
        unexpected: true,
      }),
    ).toThrow('validation_failed');
  });

  it('enforces quarantine, candidate, and resolution invariants', () => {
    expect(() => parseQuarantineCaseIntakeRequest({ expectedVersion: 1 })).toThrow(
      'validation_failed',
    );
    expect(() =>
      parseRecordResolutionCandidateRequest({
        expectedVersion: 1,
        disposition: 'attach',
        resolverVersion: 'resolver.v1',
        evidenceRefs: [],
      }),
    ).toThrow('validation_failed');
    expect(() =>
      parseResolveCaseIntakeRequest({
        expectedVersion: 2,
        candidateId: randomUUID(),
        disposition: 'create',
      }),
    ).toThrow('validation_failed');
    expect(
      parseResolveCaseIntakeRequest({
        expectedVersion: 2,
        candidateId: randomUUID(),
        disposition: 'reject',
      }).disposition,
    ).toBe('reject');
    expect(() =>
      parseResolveCaseIntakeRequest({
        expectedVersion: 2,
        candidateId: randomUUID(),
        disposition: 'unresolved',
        caseId: randomUUID(),
      }),
    ).toThrow('validation_failed');
  });

  it('parses bounded versioned case-start templates', () => {
    const parsed = parseCreateCaseStartTemplateRequest({
      templateKey: 'triage.start',
      templateVersion: 1,
      tasks: [{ title: 'Review intake' }, { title: 'Prepare response', required: false }],
    });
    expect(parsed.tasks).toHaveLength(2);
    expect(() =>
      parseCreateCaseStartTemplateRequest({
        templateKey: 'triage.start',
        templateVersion: 1,
        tasks: [{ required: true }],
      }),
    ).toThrow('validation_failed');
  });

  it('registers every intake and graph route as client-authenticated', () => {
    const operationIds = new Set(HTTP_OPERATIONS.map((operation) => operation.operationId));
    for (const operationId of [
      'acceptCaseIntake',
      'rejectCaseIntake',
      'quarantineCaseIntake',
      'admitCaseIntakeTriage',
      'recordResolutionCandidate',
      'resolveCaseIntake',
      'createCaseStartTemplate',
      'getCaseGraph',
    ]) {
      expect(operationIds.has(operationId)).toBe(true);
    }
    expect(resolveHttpAuthClass('POST', '/v1/case-intakes')).toBe('client');
    expect(resolveHttpAuthClass('POST', '/v1/case-start-templates')).toBe('client');
    expect(resolveHttpAuthClass('GET', `/v1/cases/${randomUUID()}/graph`)).toBe('client');
  });

  it('keeps graph reachability non-authoritative', () => {
    expect(GRAPH_REACHABILITY_GRANTS_AUTHORITY).toBe(false);
  });

  it('carries graph pagination and purpose through the generated SDK', async () => {
    const caseId = randomUUID();
    const after = `task:${randomUUID()}`;
    let requestedUrl = '';
    const client = new AgentDbClient({
      baseUrl: 'https://agentdb.example',
      fetchImpl: async (input) => {
        requestedUrl = String(input);
        return new Response(
          JSON.stringify({
            caseId,
            case: { caseId, title: 'Case', lifecycle: 'open', version: 1 },
            redactionPolicyVersion: 1,
            nodes: [],
            edges: [],
          }),
          { status: 200 },
        );
      },
    });
    await client.getCaseGraph(
      { caseId },
      {
        limit: 5,
        after,
        edgeLimit: 10,
        edgeAfter: `artifact-link:${randomUUID()}`,
        purpose: 'review',
      },
      { bearerToken: 'token' },
    );
    expect(requestedUrl).toContain(`/v1/cases/${caseId}/graph?`);
    expect(requestedUrl).toContain('limit=5');
    expect(requestedUrl).toContain(`after=${encodeURIComponent(after)}`);
    expect(requestedUrl).toContain('edgeLimit=10');
    expect(requestedUrl).toContain('edgeAfter=artifact-link%3A');
    expect(requestedUrl).toContain('purpose=review');
  });

  it('keeps accounts-payable-specific invariants out of case core', () => {
    const forbidden =
      /\b(accounts[_-]?payable|invoice[_-]?per[_-]?case|single[_-]?invoice|vendor[_-]?bill|po[_-]?number[_-]?required)\b/i;
    const files = [
      ...productionSources(join(repoRoot, 'packages')),
      ...productionSources(join(repoRoot, 'services')),
      ...productionSources(join(repoRoot, 'migrations', 'core')),
    ];
    const violations = files.filter((path) => forbidden.test(readFileSync(path, 'utf8')));
    expect(violations).toEqual([]);
  });
});
