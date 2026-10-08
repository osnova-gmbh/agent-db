import { describe, expect, it } from 'vitest';
import {
  parseAcceptQueryRequest,
  parseClaimWorkRequest,
  parseCreateDefinitionRequest,
  parseCreatePublisherRequest,
  parseCreateVersionRequest,
  parseGrantRunAccessRequest,
} from '../../packages/contracts/src/index.ts';

describe('publication contract schemas', () => {
  it('rejects caller identity fields on query and claim bodies', () => {
    expect(() => parseAcceptQueryRequest({ tenantId: 'x', input: { text: 'hi' } })).toThrow(
      /tenant_scope_violation/,
    );
    expect(() => parseAcceptQueryRequest({ principalId: 'x' })).toThrow(/tenant_scope_violation/);
    expect(() => parseClaimWorkRequest({ tenantId: 'x' })).toThrow(/tenant_scope_violation/);
    expect(() =>
      parseCreatePublisherRequest({ tenantId: 'x', slug: 'pub', displayName: 'P' }),
    ).toThrow(/tenant_scope_violation/);
  });

  it('rejects caller-selected routing on queries', () => {
    expect(() => parseAcceptQueryRequest({ poolId: 'p', input: { text: 'x' } })).toThrow(
      /validation_failed/,
    );
    expect(() => parseAcceptQueryRequest({ queueName: 'q', input: { text: 'x' } })).toThrow(
      /validation_failed/,
    );
    expect(() => parseAcceptQueryRequest({ attemptId: 'a', input: { text: 'x' } })).toThrow(
      /validation_failed/,
    );
  });

  it('requires query input with at least one of text or sha256', () => {
    expect(() => parseAcceptQueryRequest({})).toThrow(/validation_failed/);
    expect(() => parseAcceptQueryRequest({ input: {} })).toThrow(/validation_failed/);
    expect(() => parseAcceptQueryRequest({ input: { text: '' } })).toThrow(/validation_failed/);
    expect(parseAcceptQueryRequest({ input: { text: '   \t' } })).toEqual({
      input: { text: '   \t' },
    });
    const text = 'hello';
    const sha256 = 'a'.repeat(64);
    expect(() => parseAcceptQueryRequest({ input: { text, sha256 } })).toThrow(/validation_failed/);
    expect(parseAcceptQueryRequest({ input: { sha256 } })).toEqual({ input: { sha256 } });
  });

  it('rejects noncanonical sha256 and unknown keys on AcceptQueryRequest', () => {
    expect(() => parseAcceptQueryRequest({ input: { sha256: 'A'.repeat(64) } })).toThrow(
      /validation_failed/,
    );
    expect(() => parseAcceptQueryRequest({ input: { text: 'hi', extra: true } })).toThrow(
      /validation_failed/,
    );
    expect(() =>
      parseAcceptQueryRequest({
        input: { text: 'hi' },
        deploymentId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
    ).toThrow(/validation_failed/);
  });

  it('parses publication and grant bodies', () => {
    expect(parseCreatePublisherRequest({ slug: 'acme', displayName: 'Acme' })).toEqual({
      slug: 'acme',
      displayName: 'Acme',
    });
    const sha = 'a'.repeat(64);
    expect(
      parseCreateVersionRequest({
        versionLabel: '1.0.0',
        executableSha256: sha,
        manifestSha256: 'b'.repeat(64),
      }).executableSha256,
    ).toBe(sha);
    const grant = parseGrantRunAccessRequest({
      principalId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      permissions: ['run.read', 'run.result'],
    });
    expect(grant.permissions).toEqual(['run.read', 'run.result']);
  });

  it('accepts UUID definition stable keys and preserves legacy slug keys', () => {
    const publisherId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const stableKey = '20000000-0000-4000-8000-000000000001';
    expect(
      parseCreateDefinitionRequest({ publisherId, stableKey, displayName: 'Agent' }).stableKey,
    ).toBe(stableKey);
    expect(
      parseCreateDefinitionRequest({ publisherId, stableKey: 'researcher', displayName: 'Agent' })
        .stableKey,
    ).toBe('researcher');
    expect(() =>
      parseCreateDefinitionRequest({ publisherId, stableKey: '2not-a-uuid', displayName: 'Agent' }),
    ).toThrow(/validation_failed/);
  });
});
