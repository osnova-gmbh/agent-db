import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../deploy', import.meta.url));
const modules = ['opentofu/azure-container-apps', 'opentofu/hetzner-vps'];

function files(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name));
}
const read = (p: string) => readFileSync(p, 'utf8');
const composeFile = join(root, 'local/compose.yaml');
const envExample = join(root, 'local/agentdb.env.example');
const all = [...modules.flatMap(files), composeFile, envExample];

describe('one-click deploy modules', () => {
  it.each(modules)('%s is plain OpenTofu with the required files', (m) => {
    const names = files(m).map((f) => f.slice(join(root, m).length + 1));
    for (const f of ['versions.tf', 'variables.tf', 'main.tf', 'outputs.tf']) {
      expect(names).toContain(f);
    }
    expect(names.some((n) => /bicep/i.test(n))).toBe(false);
  });

  it('pins the public GHCR images to 0.2.3 by default', () => {
    const compose = read(composeFile);
    for (const f of [...modules.map((m) => join(root, m, 'variables.tf')), composeFile]) {
      expect(read(f)).toContain('0.2.3');
      expect(read(f)).toContain('ghcr.io/');
    }
    expect(compose).toMatch(/agentdb-postgres:/);
    expect(compose).toMatch(/agentdb-service:/);
  });

  it('carries no raw secrets, personal paths or bicep', () => {
    for (const f of all) {
      const text = read(f);
      expect(text, f).not.toMatch(/bicep/i);
      expect(text, f).not.toMatch(/[A-Za-z]:\\Users|\/home\/[a-z]|\/Users\/[A-Za-z]/);
      expect(text, f).not.toMatch(/-----BEGIN [A-Z ]*PRIVATE KEY-----/);
      expect(text, f).not.toMatch(/\b(?:password|secret|token|access_key)\s*=\s*"(?!")[^"$]{6,}"/i);
    }
  });

  it('generates credentials instead of accepting literals', () => {
    for (const m of modules) {
      expect(read(join(root, m, 'main.tf'))).toContain('random_password');
    }
    const compose = read(composeFile);
    expect(compose).toMatch(/POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD:\?/);
    expect(compose).not.toMatch(/PASSWORD[^\n]*: [^$\s]/);
  });

  it('starts the VPS module through Quadlet units', () => {
    const main = read(join(root, 'opentofu/hetzner-vps/main.tf'));
    for (const unit of ['.container', '.network', '.volume']) {
      expect(main).toContain(unit);
    }
    expect(read(join(root, 'opentofu/hetzner-vps/templates/cloud-init.yaml.tftpl'))).toContain(
      '/etc/containers/systemd/',
    );
  });

  const hasTofu = spawnSync('tofu', ['version']).status === 0;
  it.skipIf(!hasTofu)('passes tofu fmt -check', () => {
    const r = spawnSync('tofu', ['fmt', '-check', '-recursive', join(root, 'opentofu')], {
      encoding: 'utf8',
    });
    expect(r.stdout + r.stderr).toBe('');
  });

  const hasCompose = spawnSync('docker', ['compose', 'version']).status === 0;
  it.skipIf(!hasCompose)('compose config fails without secrets and renders with them', () => {
    const env = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' };
    const run = (extra: Record<string, string>) =>
      spawnSync('docker', ['compose', '-f', composeFile, 'config', '-q'], {
        env: { ...env, ...extra },
        encoding: 'utf8',
      });
    const bad = run({});
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toContain('required variable');
    const vars = Object.fromEntries(
      read(envExample)
        .split('\n')
        .filter((l) => l.includes('=') && !l.startsWith('#'))
        .map((l) => l.replace('<generate>', 'x').split('=') as [string, string]),
    );
    const ok = run(vars);
    expect(ok.stderr).toBe('');
    expect(ok.status).toBe(0);
  });
});
