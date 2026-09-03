import { describe, expect, it } from 'vitest';
import {
  parseAllocateArtifactUploadRequest,
  parseCreateContextItemRequest,
  parsePrepareActionRequest,
  parseProviderCallbackRequest,
} from '../../packages/contracts/src/index.ts';

describe('action and artifact contract schemas', () => {
  it('rejects caller identity on artifact, context, and action bodies', () => {
    expect(() =>
      parseAllocateArtifactUploadRequest({
        tenantId: 'x',
        mediaType: 'text/plain',
        classification: 'public',
      }),
    ).toThrow(/tenant_scope_violation/);
    expect(() =>
      parseCreateContextItemRequest({
        principalId: 'x',
        authorityClass: 'typed_state',
        provenance: 'p',
        classification: 'public',
        content: 'c',
      }),
    ).toThrow(/tenant_scope_violation/);
    expect(() =>
      parsePrepareActionRequest({
        tenantId: 'x',
        provider: 'test',
        credentialAccount: 'a',
        operation: 'succeed',
        idempotencyKey: 'k',
        inputSha256: 'a'.repeat(64),
      }),
    ).toThrow(/tenant_scope_violation/);
  });

  it('parses uploads, context items, actions, and callbacks', () => {
    expect(
      parseAllocateArtifactUploadRequest({
        mediaType: 'text/plain',
        classification: 'internal',
        sha256: 'b'.repeat(64),
      }).classification,
    ).toBe('internal');
    expect(
      parseCreateContextItemRequest({
        authorityClass: 'evidence',
        provenance: 'doc',
        classification: 'confidential',
        content: 'note',
      }).authorityClass,
    ).toBe('evidence');
    expect(
      parsePrepareActionRequest({
        provider: 'test',
        credentialAccount: 'acct',
        operation: 'succeed',
        idempotencyKey: 'k1',
        inputSha256: 'c'.repeat(64),
      }).operation,
    ).toBe('succeed');
    expect(
      parseProviderCallbackRequest({
        credentialAccount: 'acct',
        operation: 'succeed',
        idempotencyKey: 'k1',
        deliveryId: 'd1',
        result: 'succeeded',
      }).result,
    ).toBe('succeeded');
  });
});
