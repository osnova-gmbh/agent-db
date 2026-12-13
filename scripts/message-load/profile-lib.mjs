// Measurement helpers shared by the whole-flow run and the per-operation profiler.
//
// - PostgreSQL CPU: cgroup CPU usage of the database container (Docker, v1 or v2), or
//   the sum of utime+stime of every postgres process when --pg-cpu=proc.
// - pg_stat_statements: reset at the start of a step, top statements at the end. The
//   extension may live in any schema; the profiler finds it.
// - Wait events: pg_stat_activity sampled every `intervalMs` on a separate connection;
//   each sample counts every active client backend by wait event and statement.
// - Locks: ungranted pg_locks entries sampled at the same time, with their relation.
import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { promisify } from 'node:util';
import pg from 'pg';

const run = promisify(execFile);
const CLK_TCK = 100;

/**
 * Returns a function giving cumulative CPU seconds of the database.
 * `ssh` (a JSON array, or words separated by spaces, e.g. the ssh command with its key and
 * host) runs the reading on another machine, for a load generator that is not on the
 * database box: `docker:<container>` reads the cgroup there, `proc` sums the CPU time of
 * the postgres processes there. The ssh command is never printed.
 */
function cgroupSeconds(text) {
  const v2 = /usage_usec (\d+)/.exec(text);
  if (v2) return Number(v2[1]) / 1e6;
  const v1 = /v1 (\d+)/.exec(text);
  if (v1) return Number(v1[1]) / 1e9;
  throw new Error('no cgroup CPU usage in the container');
}

/**
 * Cumulative PostgreSQL CPU seconds. `docker:<container>` reads the container's cgroup with
 * docker exec, `proc` sums local postgres processes, and `sql` reads the server's own cgroup
 * through the superuser admin connection (pg_read_file), for a load generator that has no
 * docker CLI, such as one running in a Linux container next to the database container.
 */
export function pgCpuReader(spec, ssh, admin) {
  if (spec === 'sql') {
    if (!admin) throw new Error('--pg-cpu sql needs the admin connection');
    return async () => {
      const { rows } = await admin.client.query(
        "SELECT coalesce(pg_read_file('/sys/fs/cgroup/cpu.stat',true),'v1 '||pg_read_file('/sys/fs/cgroup/cpuacct/cpuacct.usage',true)) AS stat",
      );
      return cgroupSeconds(rows[0]?.stat ?? '');
    };
  }
  if (ssh) {
    const prefix = ssh.trim().startsWith('[') ? JSON.parse(ssh) : ssh.trim().split(/\s+/);
    const remote = async (command) => {
      const { stdout } = await run(prefix[0], [...prefix.slice(1), command], { timeout: 30000 });
      return stdout;
    };
    if (spec.startsWith('docker:')) {
      const container = spec.slice('docker:'.length);
      if (!/^[A-Za-z0-9_.-]+$/.test(container)) throw new Error('bad container name');
      return async () => {
        const stdout = await remote(
          `docker exec ${container} sh -c 'cat /sys/fs/cgroup/cpu.stat 2>/dev/null || echo "v1 $(cat /sys/fs/cgroup/cpuacct/cpuacct.usage)"'`,
        );
        const v2 = /usage_usec (\d+)/.exec(stdout);
        if (v2) return Number(v2[1]) / 1e6;
        const v1 = /v1 (\d+)/.exec(stdout);
        if (v1) return Number(v1[1]) / 1e9;
        throw new Error('no cgroup CPU usage in the remote container');
      };
    }
    if (spec === 'proc')
      return async () =>
        Number(
          (
            await remote('ps -C postgres -o times= | awk \'{s+=$1} END{printf "%d\\n", s}\'')
          ).trim(),
        );
    throw new Error('--pg-cpu must be docker:<container>, proc or sql');
  }
  if (spec.startsWith('docker:')) {
    const container = spec.slice('docker:'.length);
    // cgroup v2 (cpu.stat usage_usec) or v1 (cpuacct.usage in nanoseconds).
    const script =
      'cat /sys/fs/cgroup/cpu.stat 2>/dev/null || echo "v1 $(cat /sys/fs/cgroup/cpuacct/cpuacct.usage)"';
    return async () => {
      const { stdout } = await run('docker', ['exec', container, 'sh', '-c', script]);
      const v2 = /usage_usec (\d+)/.exec(stdout);
      if (v2) return Number(v2[1]) / 1e6;
      const v1 = /v1 (\d+)/.exec(stdout);
      if (v1) return Number(v1[1]) / 1e9;
      throw new Error('no cgroup CPU usage in the container');
    };
  }
  if (spec === 'proc') return () => processCpu((comm) => comm === 'postgres');
  throw new Error('--pg-cpu must be docker:<container>, proc or sql');
}

/** Cumulative CPU seconds of processes whose command matches, or of one pid. */
export async function processCpu(match) {
  let total = 0;
  for (const entry of await readdir('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    if (typeof match === 'number' && Number(entry) !== match) continue;
    try {
      const stat = await readFile(`/proc/${entry}/stat`, 'utf8');
      const close = stat.lastIndexOf(')');
      const comm = stat.slice(stat.indexOf('(') + 1, close);
      if (typeof match === 'function' && !match(comm)) continue;
      const fields = stat.slice(close + 2).split(' ');
      total += (Number(fields[11]) + Number(fields[12])) / CLK_TCK;
    } catch (error) {
      // A process that exits between readdir and readFile leaves no stat file.
      if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error;
    }
  }
  return total;
}

export async function connectAdmin(connection) {
  const client = new pg.Client({ ...connection, application_name: 'message-load-profiler' });
  await client.connect();
  const found = await client.query(
    "SELECT n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pg_stat_statements'",
  );
  const schema = found.rows[0]?.nspname;
  return { client, pgss: schema ? `"${schema}"` : undefined };
}

export async function resetStatements(admin) {
  if (admin.pgss) await admin.client.query(`SELECT ${admin.pgss}.pg_stat_statements_reset()`);
}

/** Top statements by total execution time, nested ones included (track=all). */
export async function topStatements(admin, limit = 15) {
  if (!admin.pgss) return [];
  const { rows } = await admin.client.query(
    `SELECT regexp_replace(left(query,160),'\\s+',' ','g') AS query, toplevel, calls::bigint AS calls,
      round(total_exec_time::numeric,1)::float AS total_ms, round(mean_exec_time::numeric,3)::float AS mean_ms,
      rows::bigint AS rows, shared_blks_hit::bigint AS hit, shared_blks_read::bigint AS read
     FROM ${admin.pgss}.pg_stat_statements
     WHERE query NOT LIKE '%pg_stat_statements%' AND query NOT LIKE '%pg_stat_activity%'
     ORDER BY total_exec_time DESC LIMIT $1`,
    [limit],
  );
  return rows.map((r) => ({ ...r, calls: Number(r.calls), rows: Number(r.rows) }));
}

/**
 * Samples active backends and ungranted locks until stop() is called. Returns counts:
 * waits[event] = samples, statements[queryPrefix][event] = samples, locks[key] = samples.
 */
export function sampleActivity(admin, intervalMs = 20) {
  const waits = new Map();
  const byStatement = new Map();
  const locks = new Map();
  let samples = 0;
  let stopped = false;
  const bump = (map, key, n = 1) => map.set(key, (map.get(key) ?? 0) + n);
  const loop = (async () => {
    while (!stopped) {
      const started = Date.now();
      const [activity, waiting] = await Promise.all([
        admin.client.query(
          `SELECT coalesce(wait_event_type||':'||wait_event,'CPU') AS ev,
            regexp_replace(left(query,90),'\\s+',' ','g') AS q
           FROM pg_stat_activity
           WHERE state='active' AND backend_type='client backend' AND pid<>pg_backend_pid()
            AND application_name<>'message-load-profiler'`,
        ),
        admin.client.query(
          `SELECT l.locktype||' '||l.mode||coalesce(' '||c.relname,'') AS k
           FROM pg_locks l LEFT JOIN pg_class c ON c.oid=l.relation WHERE NOT l.granted`,
        ),
      ]);
      samples++;
      for (const { ev, q } of activity.rows) {
        bump(waits, ev);
        let m = byStatement.get(q);
        if (!m) byStatement.set(q, (m = new Map()));
        bump(m, ev);
      }
      for (const { k } of waiting.rows) bump(locks, k);
      const rest = intervalMs - (Date.now() - started);
      if (rest > 0) await new Promise((r) => setTimeout(r, rest));
    }
  })();
  return {
    async stop() {
      stopped = true;
      await loop;
      const sorted = (m) => Object.fromEntries([...m].sort((a, b) => b[1] - a[1]));
      return {
        samples,
        waits: sorted(waits),
        locks: sorted(locks),
        statements: Object.fromEntries(
          [...byStatement]
            .map(([q, m]) => [q, sorted(m), [...m.values()].reduce((a, b) => a + b, 0)])
            .sort((a, b) => b[2] - a[2])
            .slice(0, 12)
            .map(([q, m]) => [q, m]),
        ),
      };
    },
  };
}

export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
}

/** Average active backends per sample, by wait event (the "AAS" breakdown). */
export function activeSessions(activity) {
  const out = {};
  for (const [ev, n] of Object.entries(activity.waits))
    out[ev] = Math.round((n / Math.max(1, activity.samples)) * 100) / 100;
  return out;
}
