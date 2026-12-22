import type {
  ProviderCallbackVerificationPort,
  VerifiedProviderCallbackContext,
} from '@agentdb/application';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ProviderCallbackRuntimeConfig } from './types.js';
import { AuthError, authenticationRequired } from './errors.js';

interface ParsedCallbackBody {
  readonly deliveryId: string;
}

export interface ProviderCallbackVerifierOptions extends ProviderCallbackRuntimeConfig {
  readonly now?: () => number;
}

interface ReplayEntry {
  readonly expiresAt: number;
}

/** The provider callback route; the provider id is the last path segment. */
const CALLBACK_PATH = /^\/v1\/provider-callbacks\/([a-z][a-z0-9_-]{0,63})$/;
export const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;
const TIMESTAMP = /^[0-9]{1,12}$/;

/** Version tag that opens every signed callback string. */
export const PROVIDER_CALLBACK_MAC_VERSION = 'agentdb-provider-callback.v2';

/**
 * The exact bytes a provider signs with HMAC-SHA256 under its own secret, hex encoded into
 * `x-agentdb-signature`:
 *
 *   agentdb-provider-callback.v2 LF
 *   <HTTP method, upper case> LF
 *   <request path, e.g. /v1/provider-callbacks/payments, no query> LF
 *   <x-agentdb-timestamp, decimal Unix seconds> LF
 *   <raw request body bytes>
 *
 * The method, path and timestamp cannot contain LF and the body comes last, so the
 * concatenation is unambiguous. Binding the path binds the provider: a signature made with
 * one provider's secret does not verify on another provider's route.
 */
export function providerCallbackSigningInput(
  method: string,
  path: string,
  timestamp: string,
  body: Uint8Array,
): Buffer {
  return Buffer.concat([
    Buffer.from(
      `${PROVIDER_CALLBACK_MAC_VERSION}\n${method.toUpperCase()}\n${path}\n${timestamp}\n`,
      'utf8',
    ),
    Buffer.from(body),
  ]);
}

export function signProviderCallback(
  secret: string,
  method: string,
  path: string,
  timestamp: string,
  body: Uint8Array,
): string {
  return createHmac('sha256', secret)
    .update(providerCallbackSigningInput(method, path, timestamp, body))
    .digest('hex');
}

/** The provider a callback path names, or undefined when the path is not a callback route. */
export function providerIdFromCallbackPath(path: string): string | undefined {
  return CALLBACK_PATH.exec(path)?.[1];
}

/**
 * Verifies a provider callback against the secret of the provider its path names. An
 * unknown provider is refused; the verified provider id is the path provider.
 *
 * Open: the replay cache is per process (a delivery id may replay once per API replica within
 * the window) until the delivery id is recorded in the database by core.cmd_provider_callback.
 */
export function createProviderCallbackVerifier(
  options: ProviderCallbackVerifierOptions,
): ProviderCallbackVerificationPort {
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));
  const replayCache = new Map<string, ReplayEntry>();
  return {
    capability: 'provider-callback-verification',
    async verify(input): Promise<VerifiedProviderCallbackContext> {
      const timestampRaw = input.timestampHeader?.trim();
      const signatureRaw = input.signatureHeader?.trim();
      if (!timestampRaw || !signatureRaw) {
        throw authenticationRequired('missing callback signature headers');
      }
      if (!TIMESTAMP.test(timestampRaw)) {
        throw authenticationRequired('invalid callback timestamp');
      }
      const timestamp = Number(timestampRaw);
      const age = Math.abs(now() - timestamp);
      if (age > options.replayWindowSeconds) {
        throw authenticationRequired('callback timestamp outside replay window');
      }
      const providerId = providerIdFromCallbackPath(input.path);
      const secret = providerId === undefined ? undefined : options.providerSecrets.get(providerId);
      if (providerId === undefined || !secret) {
        throw authenticationRequired('unknown callback provider');
      }
      const expected = signProviderCallback(
        secret,
        input.method,
        input.path,
        timestampRaw,
        input.body,
      );
      if (!constantTimeSignatureEqual(expected, signatureRaw.toLowerCase())) {
        throw authenticationRequired('invalid callback signature');
      }
      const parsed = parseCallbackBody(input.body);
      const replayKey = `${providerId}:${parsed.deliveryId}`;
      pruneReplayCache(replayCache, now(), options.replayCacheMaxEntries);
      if (replayCache.has(replayKey)) {
        throw authenticationRequired('duplicate callback delivery');
      }
      replayCache.set(replayKey, {
        expiresAt: now() + options.replayWindowSeconds,
      });
      return {
        providerId,
        callbackId: parsed.deliveryId,
        requestId: input.requestId,
        correlationId: input.correlationId,
      };
    },
  };
}

/**
 * Parses the callback secret setting. A JSON object maps each provider id to its own secret,
 * e.g. {"payments":"..."}; a plain value is the single legacy secret, bound to
 * `legacyProviderId` only. Anything else fails closed at startup.
 */
export function parseProviderCallbackSecrets(
  raw: string,
  legacyProviderId: string,
): ReadonlyMap<string, string> {
  const value = raw.trim();
  if (!value.startsWith('{')) {
    if (!PROVIDER_ID_PATTERN.test(legacyProviderId)) {
      throw new Error('invalid provider callback provider id');
    }
    return new Map([[legacyProviderId, raw]]);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('invalid provider callback secret map');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('invalid provider callback secret map');
  }
  const secrets = new Map<string, string>();
  for (const [providerId, secret] of Object.entries(parsed as Record<string, unknown>)) {
    if (!PROVIDER_ID_PATTERN.test(providerId) || typeof secret !== 'string' || secret === '') {
      throw new Error('invalid provider callback secret map');
    }
    secrets.set(providerId, secret);
  }
  if (secrets.size === 0) {
    throw new Error('invalid provider callback secret map');
  }
  return secrets;
}

function parseCallbackBody(body: Uint8Array): ParsedCallbackBody {
  try {
    const parsed = JSON.parse(Buffer.from(body).toString('utf8')) as { deliveryId?: unknown };
    if (typeof parsed.deliveryId !== 'string' || parsed.deliveryId.trim().length === 0) {
      throw authenticationRequired('callback delivery id missing');
    }
    return { deliveryId: parsed.deliveryId.trim() };
  } catch (error) {
    if (error instanceof AuthError) {
      throw error;
    }
    throw authenticationRequired('invalid callback body');
  }
}

function constantTimeSignatureEqual(expected: string, actual: string): boolean {
  const left = Buffer.from(expected, 'utf8');
  const right = Buffer.from(actual, 'utf8');
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

function pruneReplayCache(
  cache: Map<string, ReplayEntry>,
  nowSeconds: number,
  maxEntries: number,
): void {
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= nowSeconds) {
      cache.delete(key);
    }
  }
  while (cache.size > maxEntries) {
    const oldest = cache.keys().next().value as string;
    cache.delete(oldest);
  }
}
