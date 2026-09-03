import { describe, expect, it } from 'vitest';
import {
  parseAcceptQueryRequest,
  parseClaimWorkRequest,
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
    expect(() => parseAcceptQueryRequest({ poolId: 'p' })).toThrow(/validation_failed/);
    expect(() => parseAcceptQueryRequest({ queueName: 'q' })).toThrow(/validation_failed/);
    expect(() => parseAcceptQueryRequest({ attemptId: 'a' })).toThrow(/validation_failed/);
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
});
