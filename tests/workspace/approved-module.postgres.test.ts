import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

it(
  'installs an approved v2 reference artifact and enforces fenced worker calls on fresh PG17',
  { timeout: 120_000 },
  async () => {
    const script = fileURLToPath(new URL('./fixtures/approved-module-proof.mjs', import.meta.url));
    const result = await promisify(execFile)(process.execPath, [script], { maxBuffer: 1048576 });
    for (const proof of [
      'fresh migration and platform catalog parity',
      'exact approval, installation and repeat installation',
      'durable installation receipt and operator inspection',
      'read-only evidence preflight for approved commands and resources',
      'real worker API adapter command/query and readback',
      'resource facade projection and catalog',
      'worker business receipt rechecks authority and preserves HTTP key scope',
      'runtime readiness and admitted export envelope',
      'repeat installation preserves a revoked capability',
      'wrong immutable pin rejected',
      'revoked capability rejected',
      'expired lease rejected',
      'installation-scoped resolution exports',
      'missing binding and wrong execution rejected',
      'live binding replacement drains and preserves admitted exports',
      'tenant apply cannot take over an approved module',
      'restricted tenant executor preserves approved function integrity',
      'tenant isolation and direct export entry denied',
      'nullable integer, safe integer and serialized value bounds',
      'bounded activation lock wait',
      'immutable version cannot be republished',
      'cross-module function and resource collisions rejected',
      'active run blocks upgrade and invalid SQL catalog rolls back',
      'concurrent run admission serializes binding replacement',
      'immutable prefix and retained function mutation rejected',
      'additive Day-2 upgrade preserves approved interfaces',
    ]) {
      expect(result.stdout).toContain(`PASS ${proof}`);
    }
  },
);
