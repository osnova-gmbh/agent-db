import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import {
  rfc8785,
  parseReviewedInvoice,
  parseQueryInvoiceReviewsRequest,
} from '../../packages/contracts/src/index.ts';
import {
  verifyInvoiceReviewAttestation,
  parseReviewAttestationKeys,
} from '../../services/api/src/invoice-review-attestation.ts';
const pair = generateKeyPairSync('ed25519');
const key = {
  keyId: 'test',
  publicKeyPem: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  entraTenantId: randomUUID(),
  botAppId: randomUUID(),
  teamId: randomUUID(),
  channelId: '19:test',
  conversationId: '19:test',
};
function payload() {
  const p: Record<string, unknown> = {
    schema: 'teams.review.invoke.v1',
    occurred_at: new Date().toISOString(),
    activity_id: 'activity',
    entra_tenant_id: key.entraTenantId,
    actor_object_id: randomUUID(),
    actor_mri: '29:user',
    bot_app_id: key.botAppId,
    team_id: key.teamId,
    channel_id: key.channelId,
    conversation_id: key.conversationId,
    message_id: '12345',
    request_id: randomUUID(),
    nonce: Buffer.alloc(32, 7).toString('base64url'),
    expected_version: 1,
    verb: 'approve',
  };
  p['receipt_id'] = createHash('sha256')
    .update(rfc8785([p['entra_tenant_id'], p['bot_app_id'], p['channel_id'], p['activity_id']]))
    .digest('hex');
  return p;
}
function envelope(p: Record<string, unknown>, canonical = true) {
  const bytes = Buffer.from(canonical ? rfc8785(p) : JSON.stringify(p));
  return {
    schema: 'teams.review.attestation.v1',
    key_id: key.keyId,
    payload: bytes.toString('base64url'),
    signature: sign(null, bytes, pair.privateKey).toString('base64url'),
  };
}
describe('signed invoice review boundary', () => {
  it('verifies deterministic replay without accepting caller identity overrides', () => {
    const p = payload(),
      e = envelope(p);
    expect(verifyInvoiceReviewAttestation(e, [key])['invoke']).toEqual(p);
    expect(verifyInvoiceReviewAttestation(e, [key])).toEqual(
      verifyInvoiceReviewAttestation(e, [key]),
    );
    expect(() =>
      verifyInvoiceReviewAttestation(envelope({ ...p, humanPrincipalId: randomUUID() }), [key]),
    ).toThrow('invalid review attestation');
  });
  it.each(['actor_object_id', 'request_id', 'nonce', 'message_id', 'verb'])(
    'rejects tampered %s before a command is constructed',
    (field) => {
      const p = payload(),
        e = envelope(p);
      e.payload = Buffer.from(rfc8785({ ...p, [field]: 'forged' })).toString('base64url');
      expect(() => verifyInvoiceReviewAttestation(e, [key])).toThrow('invalid review attestation');
    },
  );
  it('rejects trusted signatures for wrong destinations, receipt identities and noncanonical bytes', () => {
    const p = payload();
    for (const v of [
      { ...p, channel_id: '19:other' },
      { ...p, receipt_id: 'f'.repeat(64) },
    ])
      expect(() => verifyInvoiceReviewAttestation(envelope(v), [key])).toThrow(
        'invalid review attestation',
      );
    expect(() => verifyInvoiceReviewAttestation(envelope(p, false), [key])).toThrow(
      'invalid review attestation',
    );
    expect(() => verifyInvoiceReviewAttestation(envelope(p), [])).toThrow(
      'invalid review attestation',
    );
  });
  it('validates exact money arithmetic, dates and bounded invoice fields', () => {
    const v = {
      supplier: 'Vendor',
      invoiceNumber: 'INV1',
      invoiceDate: '2026-10-23',
      grossAmount: '160.0000',
      currency: 'USD',
      netAmount: '150',
      taxAmount: '10',
    };
    expect(parseReviewedInvoice(v)).toEqual(v);
    for (const patch of [
      { grossAmount: '0' },
      { invoiceDate: '2026-02-30' },
      { taxAmount: '11' },
      { transactionId: randomUUID() },
      { grossAmount: 160 },
      { grossAmount: '1e3' },
      { iban: ' x' },
    ])
      expect(() => parseReviewedInvoice({ ...v, ...patch })).toThrow('validation_failed');
  });
  it('rejects corrections for approve/resume and invalid complete corrected fields', () => {
    const p = payload();
    expect(() =>
      verifyInvoiceReviewAttestation(envelope({ ...p, corrections: { supplier: 'x' } }), [key]),
    ).toThrow('invalid review attestation');
    expect(
      verifyInvoiceReviewAttestation(
        envelope({ ...p, verb: 'correct', corrections: { supplier: 'x' } }),
        [key],
      )['inputValid'],
    ).toBe(false);
  });
  it('requires exactly one bounded receipt selector', () => {
    const route = {
      namespace: 'invoice:test',
      installationId: randomUUID(),
      sourceId: randomUUID(),
      configurationSha256: 'a'.repeat(64),
      scanGeneration: 1,
    };
    expect(parseQueryInvoiceReviewsRequest({ ...route, pendingIntake: true })).toEqual({
      ...route,
      pendingIntake: true,
    });
    for (const p of [
      route,
      { ...route, pendingIntake: false },
      { ...route, pendingIntake: true, processingId: randomUUID() },
    ])
      expect(() => parseQueryInvoiceReviewsRequest(p)).toThrow('validation_failed');
  });
  it('disables absent trust and rejects duplicate or non-Ed25519 trust', () => {
    expect(parseReviewAttestationKeys(undefined)).toEqual([]);
    expect(parseReviewAttestationKeys(JSON.stringify([key]))).toEqual([key]);
    expect(() => parseReviewAttestationKeys(JSON.stringify([key, key]))).toThrow(
      'invalid review attestation configuration',
    );
  });
});

it('accepts only the exact Teams message-bound conversation suffix', () => {
  const p = payload();
  expect(
    verifyInvoiceReviewAttestation(
      envelope({ ...p, conversation_id: key.conversationId + ';messageid=' + p['message_id'] }),
      [key],
    )['invoke'],
  ).toMatchObject({ message_id: p['message_id'] });
  for (const suffix of [';messageid=999', ';messageid=' + p['message_id'] + ';other=1'])
    expect(() =>
      verifyInvoiceReviewAttestation(
        envelope({ ...p, conversation_id: key.conversationId + suffix }),
        [key],
      ),
    ).toThrow('invalid review attestation');
});
