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

  it('runs PostgreSQL as its own Azure app that the migrator waits for', () => {
    const main = read(join(root, 'opentofu/azure-container-apps/main.tf'));
    const db = main.slice(
      main.indexOf('resource "azurerm_container_app" "db"'),
      main.indexOf('resource "azurerm_container_app" "agentdb"'),
    );
    expect(db).toContain('transport        = "tcp"');
    expect(db).toContain('external_enabled = false');
    expect(db).toContain('azurerm_container_app_environment_storage.pgdata');
    const svc = main.slice(main.indexOf('resource "azurerm_container_app" "agentdb"'));
    expect(svc).not.toMatch(/name\s+= "db"/);
    expect(main).not.toContain('127.0.0.1');
    expect(svc).toContain('depends_on');
    expect(svc.indexOf('wait-for-db')).toBeGreaterThan(-1);
    expect(svc.indexOf('wait-for-db')).toBeLessThan(
      svc.indexOf('name    = "migrator"') === -1
        ? svc.indexOf('"migrator"')
        : svc.indexOf('name    = "migrator"'),
    );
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

  it('requires every credential in the local compose file and the env example lists it', () => {
    const compose = read(composeFile);
    const example = read(envExample);
    const required = [...compose.matchAll(/\$\{([A-Za-z_]+):\?/g)].map((m) => m[1] as string);
    expect(required).toContain('POSTGRES_PASSWORD');
    expect(required).toContain('AGENTDB_WORKER_CREDENTIAL');
    for (const name of required) {
      expect(example, name).toMatch(new RegExp(`^${name}=`, 'm'));
    }
  });
});
