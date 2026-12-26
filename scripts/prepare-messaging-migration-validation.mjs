import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveStackNames,
  stackLabels,
  testStackName,
} from '../packages/deployment/src/docker/naming.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve('vite'))('esbuild');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const dbImage = 'sha256:f66ab5bd517e8205a41ea4f87dcba966fa90e237ed5fbade7cc2de9018254d84';
const nodeImage = 'sha256:de170b39439eb0e5a3444ad7d60b015614a381e10fecae2e30ec9e735122f38d';

// Stack agentdb-test-t02-internal-migrations-isolated; volume and network from the naming module.
const stack = testStackName('t02-internal-migrations', 'isolated');
const names = resolveStackNames({ AGENTDB_STACK: stack }).derived;

export function composeConfig(snapshot) {
  const labels = {
    ...stackLabels({ owner: stack, purpose: 'test', createdAt: new Date().toISOString() }),
    'board.thread': 'T02',
    'com.cogit.thread': 'T02',
    'com.cogit.purpose': 'messaging-migration-validation',
  };
  const common = {
    pull_policy: 'never',
    restart: 'no',
    cpus: 0.5,
    pids_limit: 128,
    networks: ['isolated'],
    labels,
  };
  return {
    name: stack,
    services: {
      postgres: {
        ...common,
        image: dbImage,
        mem_limit: '640m',
        memswap_limit: '640m',
        shm_size: '64m',
        environment: {
          POSTGRES_USER: 'agentdb_local',
          POSTGRES_DB: 'agentdb',
          POSTGRES_PASSWORD: '${T02_FIXTURE_PASSWORD:?synthetic fixture value required}',
          POSTGRES_INITDB_ARGS: '--encoding=UTF8 --locale=C.UTF-8',
        },
        command: ['postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=20'],
        volumes: ['data:/var/lib/postgresql/data'],
        healthcheck: {
          test: ['CMD', 'pg_isready', '-U', 'agentdb_local', '-d', 'agentdb'],
          interval: '2s',
          timeout: '3s',
          retries: 20,
        },
      },
      validator: {
        ...common,
        image: nodeImage,
        mem_limit: '384m',
        memswap_limit: '384m',
        read_only: true,
        user: '1000:1000',
        cap_drop: ['ALL'],
        security_opt: ['no-new-privileges:true'],
        entrypoint: ['node'],
        command: ['/fixture/validate.cjs', '--execute-isolated'],
        environment: {
          T02_ISOLATED_VALIDATION: 'approved',
          POSTGRES_PASSWORD: '${T02_FIXTURE_PASSWORD:?synthetic fixture value required}',
          NODE_OPTIONS: '--max-old-space-size=256',
        },
        depends_on: { postgres: { condition: 'service_healthy' } },
        volumes: [{ type: 'bind', source: resolve(snapshot), target: '/fixture', read_only: true }],
        tmpfs: ['/tmp:size=32m,mode=1777'],
      },
    },
    volumes: { data: { name: names.AGENTDB_DB_VOLUME, labels } },
    networks: {
      isolated: {
        name: names.AGENTDB_NETWORK,
        internal: true,
        labels,
        ipam: { config: [{ subnet: '10.253.240.0/28' }] },
      },
    },
  };
}

export async function prepareSnapshot() {
  const outputParent = join(root, '.verification');
  mkdirSync(outputParent, { recursive: true });
  // Each preparation creates a new local artifact; never replace or delete prior work.
  const output = mkdtempSync(join(outputParent, 't02-internal-migrations-'));
  const migrations = [];
  for (const file of readdirSync(join(root, 'migrations/core'))
    .filter((name) => name.endsWith('.sql'))
    .sort()) {
    const contents = readFileSync(join(root, 'migrations/core', file));
    const normalized = contents
      .toString('utf8')
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n');
    const version = file.slice(0, 14);
    migrations.push({ identity: file.slice(0, -4), version, sha256: hash(normalized) });
    for (const directory of version <= '20261218000700' ? ['baseline', 'current'] : ['current']) {
      const destination = join(output, directory, 'migrations/core');
      mkdirSync(destination, { recursive: true });
      copyFileSync(join(root, 'migrations/core', file), join(destination, file));
    }
  }
  copyFileSync(join(root, 'docs/release-manifest.json'), join(output, 'release-manifest.json'));
  const built = await esbuild.build({
    absWorkingDir: root,
    entryPoints: ['scripts/messaging-migration/validate.mjs'],
    outfile: join(output, 'validate.cjs'),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    external: ['pg-native'],
    metafile: true,
    logLevel: 'silent',
  });
  const sourceInputs = Object.keys(built.metafile.inputs)
    .filter((file) => !file.includes('node_modules'))
    .sort();
  const proof = {
    kind: 't02-isolated-migration-validation',
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    }).trim(),
    sourceInputHashes: Object.fromEntries(
      sourceInputs.map((file) => [file, hash(readFileSync(join(root, file)))]),
    ),
    esbuildVersion: esbuild.version,
    bundleSha256: hash(readFileSync(join(output, 'validate.cjs'))),
    manifestSha256: hash(readFileSync(join(output, 'release-manifest.json'))),
    migrations,
  };
  writeFileSync(join(output, 'provenance.json'), `${JSON.stringify(proof, null, 2)}\n`);
  writeFileSync(
    join(output, 'compose.json'),
    `${JSON.stringify(composeConfig(output), null, 2)}\n`,
  );
  execFileSync(process.execPath, [join(output, 'validate.cjs'), '--check'], {
    cwd: root,
    stdio: 'pipe',
    timeout: 10_000,
  });
  return output;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  prepareSnapshot()
    .then((output) => console.log(output))
    .catch(() => {
      console.error('Offline validation preparation failed; no container was started.');
      process.exitCode = 1;
    });
}
