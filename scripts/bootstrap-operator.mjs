// Explicit local operator command; consumes existing credentials, never generates them.
import pg from 'pg';
import { readFile } from 'node:fs/promises';

async function main() {
  const file = process.argv[2];
  if (!file || process.argv.length !== 3) throw new Error('invalid input');
  const binding = JSON.parse(await readFile(file, 'utf8'));
  if (
    !binding ||
    Object.keys(binding).sort().join(',') !== 'issuer,subject' ||
    typeof binding.issuer !== 'string' ||
    typeof binding.subject !== 'string'
  )
    throw new Error('invalid input');
  const url = new URL(binding.issuer);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error('invalid issuer');
  const client = new pg.Client({
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    query_timeout: 15000,
  });
  try {
    await client.connect();
    await client.query('BEGIN');
    const result = await client.query('SELECT core.bootstrap_operator($1,$2) AS binding', [
      binding.issuer,
      binding.subject,
    ]);
    await client.query('COMMIT');
    process.stdout.write(JSON.stringify(result.rows[0].binding) + '\n');
  } finally {
    // Closing an uncommitted connection rolls the transaction back.
    await client.end();
  }
}
main().catch(() => {
  process.stderr.write(
    'Operator bootstrap failed; inspect configuration and installation state.\n',
  );
  process.exitCode = 1;
});
