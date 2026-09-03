import { createServer, type Server } from 'node:http';

export interface MetricsServerOptions {
  readonly host?: string;
  readonly port: number;
  readonly path?: string;
  readonly render: () => string;
}

export interface MetricsServer {
  listen(): Promise<{ host: string; port: number }>;
  close(): Promise<void>;
}

export function createMetricsServer(options: MetricsServerOptions): MetricsServer {
  const host = options.host ?? '127.0.0.1';
  const path = options.path ?? '/metrics';
  let server: Server | undefined;

  return {
    listen() {
      return new Promise((resolve, reject) => {
        server = createServer((request, response) => {
          if (request.url !== path || request.method !== 'GET') {
            response.statusCode = 404;
            response.end('not found');
            return;
          }
          try {
            const body = options.render();
            response.statusCode = 200;
            response.setHeader('content-type', 'text/plain; version=0.0.4; charset=utf-8');
            response.end(body);
          } catch {
            response.statusCode = 500;
            response.end('metrics render failed');
          }
        });
        server.on('error', (error) => {
          reject(new Error(`metrics server failed: ${error.message}`));
        });
        server.listen(options.port, host, () => {
          resolve({ host, port: options.port });
        });
      });
    },
    close() {
      return new Promise((resolve, reject) => {
        if (!server) {
          resolve();
          return;
        }
        server.close((error) => {
          if (error) {
            reject(new Error(`metrics server close failed: ${error.message}`));
            return;
          }
          server = undefined;
          resolve();
        });
      });
    },
  };
}
