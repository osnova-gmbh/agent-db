import { createHash, randomBytes } from 'node:crypto';

/** Per-pool worker bearer token; only `sha256Hex` is ever sent to PostgreSQL. */
export interface GeneratedWorkerToken {
  readonly token: string;
  readonly sha256Hex: string;
}

export function hashWorkerToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** 256-bit random token; hand `token` to the worker once, persist only `sha256Hex`. */
export function generateWorkerToken(): GeneratedWorkerToken {
  const token = `awt_${randomBytes(32).toString('base64url')}`;
  return { token, sha256Hex: hashWorkerToken(token) };
}

/** Builds the `workerTokens` rotation payload for the given worker names. */
export function planWorkerRotation(workerNames: readonly string[]): {
  readonly rotation: readonly { workerName: string; tokenSha256: string }[];
  readonly tokens: Readonly<Record<string, string>>;
} {
  const tokens: Record<string, string> = {};
  const rotation = workerNames.map((workerName) => {
    const generated = generateWorkerToken();
    tokens[workerName] = generated.token;
    return { workerName, tokenSha256: generated.sha256Hex };
  });
  return { rotation, tokens };
}
