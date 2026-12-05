import pg from 'pg';

/** Wait for the owned fixture's published TCP listener, not its temporary init socket. */
export async function waitForTestPostgresTcp(config: pg.ClientConfig): Promise<void> {
  const deadline = performance.now() + 30_000;
  let consecutive = 0;
  while (performance.now() < deadline) {
    const client = new pg.Client({
      ...config,
      connectionTimeoutMillis: 1_000,
      query_timeout: 1_000,
    });
    client.on('error', () => undefined);
    try {
      await client.connect();
      await client.query('SELECT 1');
      consecutive++;
      if (consecutive >= 3) return;
    } catch {
      consecutive = 0;
    } finally {
      await client.end().catch(() => undefined);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Owned PostgreSQL fixture TCP readiness timed out');
}
