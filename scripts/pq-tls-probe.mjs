/**
 * TLS handshake probe for scripts/pq-tls-fingerprint.mjs. It runs inside the pinned
 * Node image, in the network namespace of the server under test, so the client
 * (Node and its OpenSSL) is the same for every image that is compared.
 *
 * node pq-tls-probe.mjs <postgres|tls> <port> <ca.pem>
 */
import { readFileSync } from 'node:fs';
import net from 'node:net';
import tls from 'node:tls';

// Every TLS 1.3 group and suite that OpenSSL 3.5 can offer. Each is tried on its own.
export const GROUPS = [
  'X25519MLKEM768',
  'SecP256r1MLKEM768',
  'SecP384r1MLKEM1024',
  'X25519',
  'X448',
  'P-256',
  'P-384',
  'P-521',
  'ffdhe2048',
];
export const SUITES = [
  'TLS_AES_256_GCM_SHA384',
  'TLS_CHACHA20_POLY1305_SHA256',
  'TLS_AES_128_GCM_SHA256',
  'TLS_AES_128_CCM_SHA256',
];
const SSL_REQUEST = Buffer.from([0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f]);

function plainSocket(mode, port) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: '127.0.0.1', port }, () => {
      if (mode !== 'postgres') return resolve(socket);
      socket.write(SSL_REQUEST);
      socket.once('data', (answer) => {
        if (answer.length === 1 && answer[0] === 0x53) resolve(socket);
        else reject(new Error('PostgreSQL refused the TLS request'));
      });
    });
    socket.setTimeout(5000, () => socket.destroy(new Error('timeout')));
    socket.once('error', reject);
  });
}

async function handshake(mode, port, ca, options) {
  let socket;
  try {
    socket = await plainSocket(mode, port);
  } catch (error) {
    return { ok: false, error: error.code ?? error.message };
  }
  return new Promise((resolve) => {
    const secure = tls.connect(
      {
        socket,
        ca,
        servername: 'localhost',
        minVersion: 'TLSv1.3',
        maxVersion: 'TLSv1.3',
        ...options,
      },
      () => {
        const peer = secure.getPeerX509Certificate();
        const result = {
          ok: true,
          protocol: secure.getProtocol(),
          cipher: secure.getCipher().standardName,
          group: secure.getEphemeralKeyInfo().name ?? null,
          certificateKey: peer?.publicKey.asymmetricKeyType ?? null,
        };
        secure.end();
        resolve(result);
      },
    );
    secure.setTimeout(5000, () => secure.destroy(new Error('timeout')));
    secure.once('error', (error) => {
      socket.destroy();
      resolve({ ok: false, error: error.code ?? 'handshake_failed' });
    });
  });
}

export async function probe(mode, port, ca) {
  // The client offers every group, classical first: the server's choice is its policy.
  const negotiated = await handshake(mode, port, ca, { ecdhCurve: GROUPS.join(':') });
  const groups = [];
  for (const group of GROUPS) {
    if ((await handshake(mode, port, ca, { ecdhCurve: group })).ok) groups.push(group);
  }
  const suites = [];
  for (const suite of SUITES) {
    const answer = await handshake(mode, port, ca, {
      ecdhCurve: 'X25519MLKEM768',
      ciphers: suite,
    });
    if (answer.ok) suites.push(suite);
  }
  const tls12 = await handshake(mode, port, ca, {
    minVersion: 'TLSv1.2',
    maxVersion: 'TLSv1.2',
  });
  return {
    negotiated,
    acceptedGroups: groups,
    acceptedSuites: suites,
    tls12Accepted: tls12.ok,
  };
}

const [mode, port, caFile] = process.argv.slice(2);
if (mode) {
  if (!['postgres', 'tls'].includes(mode) || !/^[1-9][0-9]{0,4}$/.test(port ?? '') || !caFile)
    throw new Error('usage: node pq-tls-probe.mjs <postgres|tls> <port> <ca.pem>');
  const ca = readFileSync(caFile);
  let last;
  // The server may still be starting: retry the first handshake for up to 60 s.
  for (let attempt = 0; attempt < 120; attempt++) {
    last = await handshake(mode, Number(port), ca, { ecdhCurve: 'X25519MLKEM768' });
    if (last.ok) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!last.ok) throw new Error('No TLS handshake with the server under test: ' + last.error);
  process.stdout.write(JSON.stringify(await probe(mode, Number(port), ca)) + '\n');
}
