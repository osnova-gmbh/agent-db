// A local TLS-terminating reverse proxy for testing the load generator's https path
// (--ca, https agent) without the pilot. It listens on 127.0.0.1 with a throwaway
// self-signed certificate (written next to the other harness state, never committed) and
// forwards every request unchanged to an http upstream. The pilot test uses the real proxy
// on :443 instead.
import { execFile } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function startTlsProxy({ dir, upstream }) {
  await mkdir(dir, { recursive: true });
  const key = join(dir, 'tls-proxy.key');
  const cert = join(dir, 'tls-proxy.pem');
  await run('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-days',
    '2',
    '-keyout',
    key,
    '-out',
    cert,
    '-subj',
    '/CN=127.0.0.1',
    '-addext',
    'subjectAltName=IP:127.0.0.1',
  ]);
  const target = new URL(upstream);
  const agent = new http.Agent({ keepAlive: true, maxSockets: 4096 });
  const server = https.createServer(
    { key: await readFile(key), cert: await readFile(cert) },
    (req, res) => {
      const forward = http.request(
        {
          host: target.hostname,
          port: target.port,
          path: req.url,
          method: req.method,
          headers: req.headers,
          agent,
        },
        (up) => {
          res.writeHead(up.statusCode ?? 502, up.headers);
          up.pipe(res);
        },
      );
      forward.on('error', () => res.writeHead(502).end());
      req.pipe(forward);
    },
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    base: `https://127.0.0.1:${server.address().port}`,
    ca: cert,
    stop: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}
