import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto';
import { parseInvoiceReviewInvoke, parseReviewedInvoice, rfc8785 } from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

export interface ReviewAttestationKey {
  keyId: string;
  publicKeyPem: string;
  entraTenantId: string;
  botAppId: string;
  teamId: string;
  channelId: string;
  conversationId: string;
}
export function parseReviewAttestationKeys(raw: string | undefined): ReviewAttestationKey[] {
  if (raw === undefined || raw === '') return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('invalid review attestation configuration');
  }
  if (!Array.isArray(value) || value.length > 16)
    throw new Error('invalid review attestation configuration');
  const ids = new Set<string>();
  for (const k of value) {
    if (
      k === null ||
      typeof k !== 'object' ||
      Object.keys(k).sort().join(',') !==
        'botAppId,channelId,conversationId,entraTenantId,keyId,publicKeyPem,teamId' ||
      Object.values(k).some((v) => typeof v !== 'string' || v.length < 1 || v.length > 4096) ||
      !/^[A-Za-z0-9._-]{1,64}$/.test(k.keyId) ||
      ids.has(k.keyId) ||
      [k.entraTenantId, k.botAppId, k.teamId].some(
        (v) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v),
      ) ||
      k.channelId.length > 512 ||
      k.conversationId.length > 768
    )
      throw new Error('invalid review attestation configuration');
    try {
      if (createPublicKey(k.publicKeyPem).asymmetricKeyType !== 'ed25519') throw new Error();
    } catch {
      throw new Error('invalid review attestation configuration');
    }
    ids.add(k.keyId);
  }
  return value as ReviewAttestationKey[];
}
export function verifyInvoiceReviewAttestation(
  value: unknown,
  keys: readonly ReviewAttestationKey[],
): Record<string, unknown> {
  const deny = (): never => {
    throw new HttpCommandError('permission_denied', 'invalid review attestation', 403);
  };
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return deny();
  const e = value as Record<string, unknown>;
  if (
    Object.keys(e).sort().join(',') !== 'key_id,payload,schema,signature' ||
    e['schema'] !== 'teams.review.attestation.v1' ||
    typeof e['key_id'] !== 'string' ||
    typeof e['payload'] !== 'string' ||
    typeof e['signature'] !== 'string' ||
    e['payload'].length > 16384 ||
    !/^[A-Za-z0-9_-]+$/.test(e['payload']) ||
    !/^[A-Za-z0-9_-]{86}$/.test(e['signature'])
  )
    return deny();
  const key = keys.find((k) => k.keyId === e['key_id']);
  if (!key) return deny();
  const bytes = Buffer.from(e['payload'], 'base64url'),
    signature = Buffer.from(e['signature'], 'base64url');
  if (
    bytes.toString('base64url') !== e['payload'] ||
    signature.toString('base64url') !== e['signature']
  )
    return deny();
  let publicKey: KeyObject;
  try {
    publicKey = createPublicKey(key.publicKeyPem);
  } catch {
    return deny();
  }
  if (!verify(null, bytes, publicKey, signature)) return deny();
  let payload: Record<string, unknown>;
  try {
    payload = parseInvoiceReviewInvoke(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
      false,
    );
  } catch {
    return deny();
  }
  if (rfc8785(payload) !== bytes.toString('utf8')) return deny();
  for (const [wire, config] of [
    ['entra_tenant_id', 'entraTenantId'],
    ['bot_app_id', 'botAppId'],
    ['team_id', 'teamId'],
    ['channel_id', 'channelId'],
  ] as const)
    if (payload[wire] !== key[config]) return deny();
  if (
    payload['conversation_id'] !== key.conversationId &&
    payload['conversation_id'] !==
      key.conversationId + ';messageid=' + String(payload['message_id'])
  )
    return deny();
  const receipt = createHash('sha256')
    .update(
      rfc8785([
        payload['entra_tenant_id'],
        payload['bot_app_id'],
        payload['channel_id'],
        payload['activity_id'],
      ]),
    )
    .digest('hex');
  if (payload['receipt_id'] !== receipt) return deny();
  let inputValid = true;
  if (payload['verb'] === 'correct') {
    try {
      parseReviewedInvoice(payload['corrections']);
    } catch {
      inputValid = false;
    }
  }
  return {
    keyId: key.keyId,
    attestationSha256: createHash('sha256').update(bytes).digest('hex'),
    invoke: payload,
    inputValid,
    attestation: e,
  };
}
