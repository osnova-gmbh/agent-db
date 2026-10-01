import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runCommand } from '../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const profiles = [
  ['foundation', '.env.example', ['compose.yaml']],
  ['spike', '.env.example', ['compose.spike.yaml']],
  ['standalone', '.env.standalone.example', ['standalone.yaml']],
  ['stable', '.env.standalone.example', ['standalone.yaml', 'standalone.stable.yaml']],
] as const;

describe('local Compose listener boundaries', () => {
  for (const [name, environment, files] of profiles) {
    it(`publishes every ${name} listener only on loopback`, async () => {
      const rendered = await runCommand(
        'docker',
        [
          'compose',
          '--env-file',
          `infra/compose/${environment}`,
          ...files.flatMap((file) => ['-f', `infra/compose/${file}`]),
          'config',
          '--format',
          'json',
        ],
        { cwd: repoRoot },
      );
      const config = JSON.parse(rendered.stdout) as {
        services: Record<string, { ports?: Array<{ host_ip?: string }> }>;
      };
      const published = Object.values(config.services).flatMap((service) => service.ports ?? []);
      expect(published.length).toBeGreaterThan(0);
      for (const port of published) expect(port.host_ip).toBe('127.0.0.1');
    });
  }
});
