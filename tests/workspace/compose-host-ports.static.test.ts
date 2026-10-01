import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  assertUniqueHostPorts,
  collectIsolatedComposeHostPorts,
  extractComposePublishPorts,
  extractIsolatedTestHostPorts,
} from '../../scripts/collect-compose-host-ports.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('compose host port isolation', () => {
  it('parses compose publish defaults and isolated test assignments', () => {
    expect(
      extractComposePublishPorts("      - '127.0.0.1:${POSTGRES_HOST_PORT:-55432}:5432'\n"),
    ).toEqual([55432]);
    expect(
      extractIsolatedTestHostPorts(
        "await composeUp({ paths, env });\n    POSTGRES_HOST_PORT: '55434',\n",
      ),
    ).toEqual([55434]);
    expect(
      extractIsolatedTestHostPorts(
        'const port = 55440;\n    POSTGRES_HOST_PORT: String(port),\n    await composeUp({ paths, env });\n',
      ),
    ).toEqual([55440]);
    expect(extractIsolatedTestHostPorts("POSTGRES_HOST_PORT: '55434'")).toEqual([]);
  });

  it('rejects two isolated projects that share a host port', () => {
    expect(() =>
      assertUniqueHostPorts([
        { file: 'tests/a.test.ts', port: 55434 },
        { file: 'tests/b.test.ts', port: 55434 },
      ]),
    ).toThrow(/55434/);
  });

  it('keeps committed isolated compose host ports unique', async () => {
    const entries = await collectIsolatedComposeHostPorts(repoRoot);
    expect(entries.length).toBeGreaterThan(3);
    expect(() => assertUniqueHostPorts(entries)).not.toThrow();
  });
});
