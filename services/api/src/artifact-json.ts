import { createHash } from 'node:crypto';
import type { ApiArtifactTransferPort } from '@agentdb/application';
import { HttpCommandError } from './errors.js';

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new HttpCommandError('validation_failed', 'artifact JSON object');
  return value as Record<string, unknown>;
}
export async function artifactJson(
  value: unknown,
  artifacts: ApiArtifactTransferPort,
  maxBytes = 1000000,
): Promise<{ value: Record<string, unknown>; text: string }> {
  const commitment = record(value);
  if (
    typeof commitment['handle'] !== 'string' ||
    typeof commitment['byteLength'] !== 'number' ||
    commitment['byteLength'] < 1 ||
    commitment['byteLength'] > maxBytes ||
    commitment['mediaType'] !== 'application/json'
  )
    throw new HttpCommandError('validation_failed', 'committed JSON artifact');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of await artifacts.get(commitment['handle'])) {
    size += chunk.byteLength;
    if (size > maxBytes)
      throw new HttpCommandError('validation_failed', 'committed JSON artifact bound');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (
    size !== commitment['byteLength'] ||
    createHash('sha256').update(bytes).digest('hex') !== commitment['sha256']
  )
    throw new HttpCommandError('validation_failed', 'committed JSON artifact commitment');
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    return { value: record(JSON.parse(text)), text };
  } catch {
    throw new HttpCommandError('validation_failed', 'committed JSON JSON');
  }
}
