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
const transport = join(root, 'local/compose.pq.yaml');
const all = [transport, ...modules.flatMap(files), composeFile, envExample];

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

  it('mounts only the database CA in production clients and enables both TLS endpoints', () => {
    expect(read(composeFile)).toContain('-f deploy/local/compose.pq.yaml');
    const overlay = read(transport);
    const service = (name: string) => overlay.split('  ' + name + ':\n')[1]!.split(/\n  \w+:/)[0]!;
    expect(service('db')).toContain('config_file=/etc/postgresql/postgresql-pq.conf');
    expect(service('db')).toContain('}:/run/agentdb-tls:ro');
    for (const name of ['api', 'coordinator', 'migrator']) {
      const client = service(name);
      expect(client).toContain('AGENTDB_PG_TLS_CA_FILE: /run/agentdb-pg-tls/ca.crt');
      expect(client.match(/.*AGENTDB_PG_TLS_DIR.*/g)).toEqual([
        expect.stringMatching(
          /AGENTDB_PG_TLS_DIR:\?[^}]+\}\/ca\.crt:\/run\/agentdb-pg-tls\/ca\.crt:ro$/,
        ),
      ]);
    }
    expect(service('api')).toContain('AGENTDB_API_TLS_DIR:?');
    expect(service('api')).toContain('AGENTDB_TLS_CERT_FILE: /run/agentdb-tls/server.crt');
    expect(service('api')).toContain('AGENTDB_TLS_KEY_FILE: /run/agentdb-tls/server.key');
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

  it('isolates managed TLS keys and preserves end-to-end TLS over TCP', () => {
    const main = read(join(root, modules[0]!, 'main.tf'));
    const [db, client] = main.split('resource "azurerm_container_app" "agentdb"');
    expect(db).toContain('["pg-cert", "pg-key"]');
    expect(db).toContain('chown 999:999 server.crt server.key');
    expect(db).toContain('config_file=/etc/postgresql/postgresql-pq.conf');
    expect(client).not.toContain('"pg-key"');
    expect(client).toContain('["api-cert", "api-key", "pg-ca"]');
    expect(client).toContain('chown 10001:1000 server.crt server.key');
    expect(client).toMatch(/transport\s+= "tcp"/);
    expect(client).toMatch(/exposed_port\s+= 8080/);
    expect(main).toMatch(/AGENTDB_PG_TLS_CA_FILE\s+= "\/run\/pg-ca\/ca.crt"/);
    expect(client!.match(/path = "\/run\/pg-ca"/g)).toHaveLength(4);
    expect(client!.match(/path = "\/run\/agentdb-tls"/g)).toHaveLength(2);
    expect(client).toContain('AGENTDB_TLS_KEY_FILE');
    expect(client).toContain('AGENTDB_TLS_CERT_FILE');
  });

  it('gates both persistent binds on the encrypted mount and scopes the TLS keys', () => {
    const dir = join(root, modules[1]!, 'templates');
    const prep = read(join(dir, 'prepare.sh.tftpl'));
    const db = read(join(dir, 'db.container.tftpl'));
    const svc = read(join(dir, 'service.container.tftpl'));
    expect(prep.indexOf('cryptsetup status')).toBeGreaterThan(0);
    expect(prep.indexOf('cryptsetup status')).toBeLessThan(prep.indexOf('install -d'));
    for (const token of ['LUKS[12]', 'boot_id', 'mapper_device', 'ML-DSA-65'])
      expect(prep).toContain(token);
    for (const unit of [db, svc]) {
      expect(unit).toContain('RequiresMountsFor=/srv/agentdb');
      expect(unit).toContain('ExecStartPre=/usr/local/sbin/agentdb-prepare');
    }
    expect(db).toContain('Volume=/srv/agentdb/pgdata:/var/lib/postgresql/data');
    expect(db).toContain('config_file=/etc/postgresql/postgresql-pq.conf');
    expect(svc).toContain('Volume=/srv/agentdb/artifacts:/var/lib/agentdb/artifacts');
    expect(svc).toContain('AGENTDB_STORAGE_ENCRYPTION_MARKER_PATH=/run/unlock.json');
    expect(svc).toContain('Volume=/srv/agentdb/tls/db/server.crt:/run/pg-ca.crt:ro');
    expect(svc).not.toContain('Volume=/srv/agentdb/tls/db:');
    expect(svc).toMatch(/if command == "api"[^]*AGENTDB_TLS_KEY_FILE[^]*endif/);
  });

  it('starts the VPS module through Quadlet units', () => {
    const main = read(join(root, 'opentofu/hetzner-vps/main.tf'));
    for (const unit of ['.container', '.network']) {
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

  it('keeps the Azure shares on the module storage account, encrypted with the customer key', () => {
    const main = read(join(root, 'opentofu/azure-container-apps/main.tf'));
    const vars = read(join(root, 'opentofu/azure-container-apps/variables.tf'));
    const shares = [...main.matchAll(/resource "azurerm_storage_share" "(\w+)" \{([^}]*)\}/g)];
    expect(shares.map((m) => m[1])).toEqual(['pgdata', 'artifacts']);
    for (const share of shares) {
      expect(share[2]).toMatch(/storage_account_id\s*=\s*azurerm_storage_account\.this\.id\n/);
    }
    expect(main).not.toMatch(/storage_account_id\s*=\s*var\./);
    const account = main.slice(
      main.indexOf('resource "azurerm_storage_account" "this"'),
      main.indexOf('resource "azurerm_storage_share"'),
    );
    expect(account).toMatch(/customer_managed_key \{[^}]*key_vault_key_id\s*=\s*var\.cmk_key_ref/);
    expect(account).toMatch(/user_assigned_identity_id\s*=\s*var\.cmk_identity_id/);
    expect(account).toMatch(/min_tls_version\s*=\s*"TLS1_2"/);
    expect(account).toMatch(/https_traffic_only_enabled\s*=\s*true/);
    expect(account).toMatch(/allow_nested_items_to_be_public\s*=\s*false/);
    expect(main).toContain('AGENTDB_STORAGE_ENCRYPTION_MODE  = "managed-cloud-cmk"');
    for (const v of ['cmk_key_ref', 'cmk_identity_id', 'oidc_issuer', 'oidc_jwks_uri', 'name']) {
      const block = vars.slice(vars.indexOf(`variable "${v}"`));
      expect(block.slice(0, block.indexOf('\n}\n')), v).toContain('validation {');
    }
  });

  it('mounts Azure artifacts private to the non-root service user', () => {
    const main = read(join(root, 'opentofu/azure-container-apps/main.tf'));
    const dockerfile = read(join(root, '../infra/service/Dockerfile'));
    expect(dockerfile).toMatch(/useradd --system --uid 10001 --gid node/);
    expect(dockerfile).toMatch(/^USER agentdb$/m);
    expect(main).toMatch(/mount_options = "uid=10001,gid=1000,dir_mode=0700,file_mode=0600,nobrl"/);
    expect(main).toMatch(/mount_options = "uid=999,gid=999,dir_mode=0700,file_mode=0600,nobrl"/);
  });

  it('validates every VPS input that reaches the firewall, the env file or a unit file', () => {
    const vars = read(join(root, 'opentofu/hetzner-vps/variables.tf'));
    for (const v of [
      'name',
      'ssh_public_key',
      'admin_cidrs',
      'registry',
      'image_tag',
      'oidc_issuer',
      'oidc_jwks_uri',
    ]) {
      const block = vars.slice(vars.indexOf(`variable "${v}"`));
      expect(block.slice(0, block.indexOf('\n}\n')), v).toContain('validation {');
    }
    expect(vars).toMatch(/tonumber\(split\("\/", c\)\[1\]\) > 0/);
    expect(vars).toContain('strcontains(var.ssh_public_key, "PRIVATE KEY")');
  });

  it('hardens every VPS Quadlet container and names the storage encryption mode', () => {
    const dir = join(root, 'opentofu/hetzner-vps/templates');
    const units = readdirSync(dir).filter((f) => f.endsWith('.container.tftpl'));
    expect(units.sort()).toEqual(['db.container.tftpl', 'service.container.tftpl']);
    for (const unit of units) {
      const text = read(join(dir, unit));
      expect(text, unit).toMatch(/^ReadOnly=true$/m);
      expect(text, unit).toMatch(/^Tmpfs=\/tmp:rw,[^\n]*nosuid,nodev/m);
      expect(text, unit).toMatch(/^DropCapability=ALL$/m);
      expect(text, unit).toMatch(/^NoNewPrivileges=true$/m);
      expect(text, unit).not.toMatch(/Privileged|PodmanArgs|SecurityLabelDisable/);
    }
    expect(read(join(dir, 'db.container.tftpl'))).toMatch(/^Tmpfs=\/var\/run\/postgresql:/m);
    const main = read(join(root, 'opentofu/hetzner-vps/main.tf'));
    expect(main).toContain('"AGENTDB_STORAGE_ENCRYPTION_MODE=dm-crypt"');
    expect(main).toContain('"AGENTDB_DEPLOYMENT_MODE=production"');
    expect(read(join(dir, 'cloud-init.yaml.tftpl'))).toMatch(
      /path: \/etc\/agentdb\/agentdb\.env\n\s+permissions: '0600'\n\s+owner: root:root/,
    );
  });

  it('hardens every local compose service and binds the API to loopback only', () => {
    const compose = read(composeFile);
    const services = compose.slice(
      compose.indexOf('\nservices:\n'),
      compose.indexOf('\nvolumes:\n'),
    );
    const names = [...services.matchAll(/^ {2}([a-z]+):$/gm)].map((m) => m[1]);
    expect(names).toEqual(['db', 'migrator', 'api', 'coordinator']);
    const blocks = services.split(/^ {2}(?=[a-z]+:$)/m).slice(1);
    for (const block of blocks) expect(block).toContain('<<: *hardening');
    expect(compose).toMatch(/x-hardening: &hardening\n(?: {2}[^\n]*\n)*? {2}read_only: true/);
    expect(compose).toMatch(/ {2}cap_drop: \[ALL\]/);
    expect(compose).toMatch(/no-new-privileges:true/);
    const ports = [...compose.matchAll(/ports: \[([^\]]*)\]/g)].map((m) => m[1]);
    expect(ports).toEqual(["'127.0.0.1:${AGENTDB_API_HOST_PORT:-18080}:8080'"]);
  });
});
