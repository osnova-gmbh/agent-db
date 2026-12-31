/**
 * Post-quantum TLS fingerprint of an AgentDb PostgreSQL image and service image.
 *
 *   node scripts/pq-tls-fingerprint.mjs --postgres-image REF --service-image REF [--out FILE]
 *   node scripts/pq-tls-fingerprint.mjs --compare A.json B.json
 *
 * PostgreSQL runs with the production overlay baked into the image
 * (config_file=/etc/postgresql/postgresql-pq.conf); the service image serves TLS
 * through its own platform-runtime pqServerTls policy. One fixed client, the pinned
 * Node image below, probes each server with every TLS 1.3 group and suite on its own,
 * and with TLS 1.2. Two images have the same PQ TLS behaviour when their `tls`
 * sections are equal; --compare exits 1 and lists the differences otherwise.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The same immutable multi-arch (linux/amd64 + linux/arm64) OCI index of the Node 24 image that infra/service/Dockerfile builds on.
export const PROBE_IMAGE =
  'node@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f';
// Today's policy: TLS 1.3 only, X25519MLKEM768 only, OpenSSL's default TLS 1.3 suites.
export const EXPECTED_TLS = {
  negotiated: {
    ok: true,
    protocol: 'TLSv1.3',
    cipher: 'TLS_AES_256_GCM_SHA384',
    group: 'X25519MLKEM768',
    certificateKey: 'ml-dsa-65',
  },
  acceptedGroups: ['X25519MLKEM768'],
  acceptedSuites: [
    'TLS_AES_256_GCM_SHA384',
    'TLS_CHACHA20_POLY1305_SHA256',
    'TLS_AES_128_GCM_SHA256',
  ],
  tls12Accepted: false,
};

const scripts = fileURLToPath(new URL('.', import.meta.url));

/** The pgvector version docs/release-manifest.json pins for the PostgreSQL image. */
export function pinnedVectorVersion(
  manifest = JSON.parse(readFileSync(join(scripts, '..', 'docs', 'release-manifest.json'), 'utf8')),
) {
  const entries = [
    ...(manifest?.postgres?.extensions?.required ?? []),
    ...(manifest?.postgres?.extensions?.optional ?? []),
  ].filter((entry) => entry?.name === 'vector');
  if (entries.length !== 1 || !/^\d+\.\d+\.\d+$/.test(entries[0].version ?? ''))
    throw new Error('docs/release-manifest.json must pin exactly one vector extension version.');
  return entries[0].version;
}

/**
 * Parse `SELECT name, default_version FROM pg_available_extensions WHERE name = 'vector'`
 * (psql -At output, `name|version`). Fails closed when vector is missing or not the pin.
 */
export function parseVectorExtension(output, pinned = pinnedVectorVersion()) {
  const rows = String(output ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split('|'));
  if (rows.length !== 1 || rows[0].length !== 2 || rows[0][0] !== 'vector' || !rows[0][1])
    throw new Error('The vector extension is not available in the PostgreSQL image.');
  if (rows[0][1] !== pinned)
    throw new Error(
      `The PostgreSQL image ships vector ${rows[0][1]}, but docs/release-manifest.json pins ${pinned}.`,
    );
  return { vector: rows[0][1] };
}

export function compareFingerprints(left, right) {
  const differences = [];
  const walk = (a, b, path) => {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
        walk(a[key], b[key], path ? `${path}.${key}` : key);
      return;
    }
    differences.push(`${path}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  };
  for (const image of ['postgres', 'service'])
    walk(left[image]?.tls, right[image]?.tls, `${image}.tls`);
  walk(left.postgres?.extensions, right.postgres?.extensions, 'postgres.extensions');
  return differences;
}

const docker = (...args) =>
  execFileSync(process.env.AGENTDB_DOCKER_BIN || 'docker', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 300_000,
  }).trim();

function runProbe(container, mode, port, dir) {
  const output = docker(
    'run',
    '--rm',
    '--network',
    `container:${container}`,
    '-v',
    `${join(scripts, 'pq-tls-probe.mjs')}:/probe/pq-tls-probe.mjs:ro`,
    '-v',
    `${dir}:/certs:ro`,
    PROBE_IMAGE,
    'node',
    '/probe/pq-tls-probe.mjs',
    mode,
    String(port),
    '/certs/server.crt',
  );
  return JSON.parse(output.split('\n').at(-1));
}

function keep(error, container) {
  try {
    process.stderr.write(docker('logs', '--tail', '50', container) + '\n');
  } catch (logError) {
    // The container may not have started; the original error is thrown below.
    process.stderr.write(`No logs for ${container}: ${logError.message}\n`);
  }
  throw error;
}

export function fingerprint({ postgresImage, serviceImage }) {
  const dir = mkdtempSync(resolve('.pq-fingerprint-'));
  const tag = `${process.pid}-${Date.now()}`;
  const pg = `agentdb-pq-fp-pg-${tag}`;
  const svc = `agentdb-pq-fp-svc-${tag}`;
  chmodSync(dir, 0o755);
  try {
    // ML-DSA-65 certificate made with the PostgreSQL image's own OpenSSL, as in production.
    docker(
      'run',
      '--rm',
      '-v',
      `${dir}:/certs`,
      postgresImage,
      'sh',
      '-ec',
      'openssl req -x509 -newkey ML-DSA-65 -nodes -days 1 -keyout /certs/server.key ' +
        '-out /certs/server.crt -subj /CN=localhost ' +
        '-addext subjectAltName=DNS:localhost,IP:127.0.0.1; ' +
        'cp /certs/server.key /certs/service.key; chmod 644 /certs/service.key /certs/server.crt; ' +
        'chown root:postgres /certs/server.key; chmod 640 /certs/server.key',
    );
    const facts = (image, script) =>
      docker('run', '--rm', '--entrypoint', 'sh', image, '-ec', script);
    const result = {
      probeImage: PROBE_IMAGE,
      postgres: {
        image: postgresImage,
        facts: {
          server: facts(postgresImage, 'postgres --version'),
          openssl: facts(postgresImage, 'openssl version'),
          libssl: facts(
            postgresImage,
            "dpkg-query -W -f '${db:Status-Abbrev}${Package} ${Version}\\n' 'libssl3*' | sed -n 's/^ii *//p'",
          ),
        },
      },
    };
    docker(
      'run',
      '-d',
      '--name',
      pg,
      '-e',
      'POSTGRES_PASSWORD=fingerprint-only',
      '-v',
      `${dir}:/run/agentdb-tls:ro`,
      postgresImage,
      'postgres',
      '-c',
      'config_file=/etc/postgresql/postgresql-pq.conf',
    );
    try {
      result.postgres.tls = runProbe(pg, 'postgres', 5432, dir);
      result.postgres.extensions = parseVectorExtension(
        docker(
          'exec',
          pg,
          'psql',
          '-U',
          'postgres',
          '-At',
          '-c',
          "SELECT name, default_version FROM pg_available_extensions WHERE name = 'vector'",
        ),
      );
    } catch (error) {
      keep(error, pg);
    }
    if (serviceImage) {
      // Serve TLS from the service image's built platform-runtime policy module.
      const server =
        "const {pqServerTls}=await import('/app/packages/platform-runtime/dist/pq-tls.js');" +
        "const tls=await import('node:tls');" +
        'const s=tls.createServer(pqServerTls(process.env),(c)=>c.end());' +
        "s.listen(8443,'127.0.0.1');";
      docker(
        'run',
        '-d',
        '--name',
        svc,
        '--entrypoint',
        'node',
        '-e',
        'AGENTDB_TLS_CERT_FILE=/run/agentdb-tls/server.crt',
        '-e',
        'AGENTDB_TLS_KEY_FILE=/run/agentdb-tls/service.key',
        '-v',
        `${dir}:/run/agentdb-tls:ro`,
        serviceImage,
        '--input-type=module',
        '-e',
        server,
      );
      result.service = {
        image: serviceImage,
        facts: {
          node: facts(serviceImage, 'node --version'),
          openssl: docker(
            'run',
            '--rm',
            '--entrypoint',
            'node',
            serviceImage,
            '-p',
            'process.versions.openssl',
          ),
        },
      };
      try {
        result.service.tls = runProbe(svc, 'tls', 8443, dir);
      } catch (error) {
        keep(error, svc);
      }
    }
    return result;
  } finally {
    for (const name of [pg, svc]) {
      try {
        docker('rm', '-f', '-v', name);
      } catch (cleanupError) {
        // A container that never started has nothing to remove.
        if (!/No such container/i.test(String(cleanupError.stderr ?? cleanupError.message)))
          process.stderr.write(`Container cleanup ${name}: ${cleanupError.message}\n`);
      }
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

function main(argv) {
  if (argv[0] === '--compare') {
    const [left, right] = argv.slice(1).map((file) => JSON.parse(readFileSync(file, 'utf8')));
    const differences = compareFingerprints(left, right);
    if (differences.length) {
      process.stderr.write('PQ TLS fingerprints differ:\n' + differences.join('\n') + '\n');
      process.exitCode = 1;
    } else process.stdout.write('PQ TLS fingerprints are identical.\n');
    return;
  }
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const key = {
      '--postgres-image': 'postgresImage',
      '--service-image': 'serviceImage',
      '--out': 'out',
    }[argv[index]];
    if (!key || !argv[index + 1]) throw new Error('Unknown or incomplete argument ' + argv[index]);
    options[key] = argv[index + 1];
  }
  if (!options.postgresImage) throw new Error('--postgres-image is required');
  const result = fingerprint(options);
  const text = JSON.stringify(result, null, 2) + '\n';
  if (options.out) writeFileSync(options.out, text);
  process.stdout.write(text);
  const expected = {
    postgres: { tls: EXPECTED_TLS, extensions: { vector: pinnedVectorVersion() } },
    service: { tls: EXPECTED_TLS },
  };
  if (!options.serviceImage) delete expected.service;
  const differences = compareFingerprints(result, expected);
  if (differences.length) {
    process.stderr.write(
      'PQ TLS policy differs from the expected policy:\n' + differences.join('\n') + '\n',
    );
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2));
