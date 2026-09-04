import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { removePath } from './cleanup.mjs';

export const SHADOW_CLIENT_MARKER = 'AGENTDB_SHADOW_CLIENT.json';

export async function withShadowOutput(outputDir, fn) {
  removePath(outputDir);
  try {
    return await fn();
  } catch (error) {
    removePath(outputDir);
    throw error;
  }
}

export function hasShadowClientMarker(outputDir) {
  return existsSync(join(outputDir, SHADOW_CLIENT_MARKER));
}
