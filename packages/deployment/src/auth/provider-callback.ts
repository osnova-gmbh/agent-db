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
  readonly resolveProviderId: (body: Uint8Array) => string;
  readonly now?: () => number;
}

interface ReplayEntry {
  readonly expiresAt: number;
}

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
      const timestamp = Number(timestampRaw);
      if (!Number.isFinite(timestamp)) {
        throw authenticationRequired('invalid callback timestamp');
      }
      const age = Math.abs(now() - timestamp);
      if (age > options.replayWindowSeconds) {
        throw authenticationRequired('callback timestamp outside replay window');
      }
      const parsed = parseCallbackBody(input.body);
      const providerId = options.resolveProviderId(input.body);
      const replayKey = `${providerId}:${parsed.deliveryId}`;
      pruneReplayCache(replayCache, now(), options.replayCacheMaxEntries);
      if (replayCache.has(replayKey)) {
        throw authenticationRequired('duplicate callback delivery');
      }
      const expected = signCallback(options.signingSecret, timestampRaw, input.body);
      if (!constantTimeSignatureEqual(expected, signatureRaw)) {
        throw authenticationRequired('invalid callback signature');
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

function signCallback(secret: string, timestamp: string, body: Uint8Array): string {
  const payload = Buffer.concat([Buffer.from(timestamp, 'utf8'), Buffer.from(body)]);
  return createHmac('sha256', secret).update(payload).digest('hex');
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

export function defaultProviderIdResolver(providerId: string): (body: Uint8Array) => string {
  return () => providerId;
}
