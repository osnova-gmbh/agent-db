#!/usr/bin/env node
// Apply one PostgreSQL tuning candidate (candidates.json) at a time, run a measurement
// command, and put the previous configuration back, also when the command fails.
//
//   node tune.mjs list
//   node tune.mjs apply  <candidate> --admin-url <url> [--state file] [--restart-cmd "..."] [--set name=value ...]
//   node tune.mjs revert <candidate> --admin-url <url> [--state file] [--restart-cmd "..."]
//   node tune.mjs run    <candidate> --admin-url <url> [...] -- <measurement command ...>
//   node tune.mjs sweep  <candidate>[,<candidate>...] --admin-url <url> [...] -- <measurement command ...>
//
// `sweep` runs the measurement on the unchanged configuration before the first candidate,
// after every candidate and so between all of them, so drift shows.
// With --name <local stack> the admin connection comes from stack.mjs's state instead.
//
// Settings are changed with ALTER SYSTEM and pg_reload_conf(); a setting that needs a
// restart (shared_buffers) needs --restart-cmd, for example
// `docker restart <container>` or `systemctl restart postgresql`. Before it changes a
// setting, tune.mjs records how it was configured: if postgresql.auto.conf already set it,
// revert writes that value back, otherwise revert uses ALTER SYSTEM RESET and the value of
// postgresql.conf applies again. The record is written to --state (default
// ./pg-tuning-state.json) before anything changes, so `revert` works after a crash.
//
// Refused: synchronous_commit, fsync, full_page_writes. Secrets (the admin URL) are never
// printed.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { settingTook } from './settings.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const FORBIDDEN = new Set(['synchronous_commit', 'fsync', 'full_page_writes']);
const { positionals, values: args } = parseArgs({
  allowPositionals: true,
  options: {
    'admin-url': { type: 'string' },
    name: { type: 'string' },
    state: { type: 'string', default: 'pg-tuning-state.json' },
    'restart-cmd': { type: 'string' },
    set: { type: 'string', multiple: true, default: [] },
    'settle-ms': { type: 'string', default: '3000' },
  },
});
const dashdash = process.argv.indexOf('--');
const command = dashdash === -1 ? [] : process.argv.slice(dashdash + 1);
const catalog = JSON.parse(await readFile(join(here, 'candidates.json'), 'utf8')).candidates;

function candidate(name) {
  const c = catalog[name];
  if (!c) throw new Error(`unknown candidate ${name}; known: ${Object.keys(catalog).join(', ')}`);
  const settings = { ...c.settings };
  for (const o of args.set) {
    const [k, v] = [o.slice(0, o.indexOf('=')), o.slice(o.indexOf('=') + 1)];
    if (!(k in settings)) throw new Error(`--set ${k}: not a setting of ${name}`);
    settings[k] = v;
  }
  for (const k of Object.keys(settings))
    if (FORBIDDEN.has(k.toLowerCase())) throw new Error(`${k} is never changed`);
  const text = JSON.stringify([settings, c.sql ?? {}]).toLowerCase();
  for (const f of FORBIDDEN) if (text.includes(f)) throw new Error(`${f} is never changed`);
  return { ...c, name, settings };
}

async function connection() {
  if (args['admin-url']) return { connectionString: args['admin-url'] };
  if (args.name) {
    const stack = JSON.parse(
      await readFile(resolve(here, '../../../.message-load', args.name, 'stack.json'), 'utf8'),
    );
    return stack.admin;
  }
  throw new Error('--admin-url or --name is needed');
}

async function withClient(fn) {
  const client = new pg.Client(await connection());
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function readState() {
  return existsSync(args.state) ? JSON.parse(await readFile(args.state, 'utf8')) : {};
}

async function restart() {
  if (!args['restart-cmd']) throw new Error('this change needs a restart: give --restart-cmd');
  await new Promise((res, rej) =>
    spawn(args['restart-cmd'], { shell: true, stdio: 'inherit' }).on('exit', (c) =>
      c === 0 ? res() : rej(new Error(`restart command exited ${c}`)),
    ),
  );
  for (let i = 0; i < 60; i++) {
    try {
      await withClient((c) => c.query('SELECT 1'));
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error('PostgreSQL did not come back after the restart');
}

const quote = (v) => `'${String(v).replaceAll("'", "''")}'`;
const ident = (k) => {
  if (!/^[a-z_.]+$/.test(k)) throw new Error(`bad setting name ${k}`);
  return k;
};

async function apply(name) {
  const c = candidate(name);
  const state = await readState();
  if (state[name])
    throw new Error(`${name} is already applied (state ${args.state}); revert it first`);
  const before = await withClient(async (client) => {
    const out = {};
    for (const k of Object.keys(c.settings)) {
      const { rows } = await client.query(
        'SELECT setting,unit,source,sourcefile,context FROM pg_settings WHERE name=$1',
        [k],
      );
      if (!rows[0]) throw new Error(`unknown setting ${k}`);
      const raw = await client.query('SELECT current_setting($1) AS v', [k]);
      // ALTER SYSTEM cannot override a value given on the server command line (`-c`, the
      // usual docker form) or by an environment variable: the run would measure nothing.
      if (['command line', 'environment variable', 'override'].includes(rows[0].source))
        throw new Error(
          `${k} is set by the server's ${rows[0].source} (${raw.rows[0].v}); ALTER SYSTEM cannot change it, so ${name} cannot be measured this way`,
        );
      out[k] = {
        value: raw.rows[0].v,
        inAutoConf:
          rows[0].source === 'configuration file' &&
          String(rows[0].sourcefile).endsWith('postgresql.auto.conf'),
        restart: rows[0].context === 'postmaster',
      };
    }
    return out;
  });
  state[name] = { appliedAt: new Date().toISOString(), before };
  await writeFile(args.state, JSON.stringify(state, null, 2));
  let needsRestart = false;
  await withClient(async (client) => {
    for (const [k, v] of Object.entries(c.settings)) {
      await client.query(`ALTER SYSTEM SET ${ident(k)} = ${quote(v)}`);
      needsRestart ||= before[k].restart;
    }
    for (const sql of c.sql?.apply ?? []) await client.query(sql);
    await client.query('SELECT pg_reload_conf()');
  });
  if (needsRestart) await restart();
  await new Promise((r) => setTimeout(r, Number(args['settle-ms'])));
  const shown = await withClient(async (client) => {
    const out = {};
    for (const k of Object.keys(c.settings))
      out[k] = (await client.query('SELECT current_setting($1) AS v', [k])).rows[0].v;
    return out;
  });
  console.log(`applied ${name}: ${JSON.stringify(shown)}`);
  const missed = Object.entries(c.settings).filter(([k, v]) => !settingTook(k, v, shown[k]));
  // `run` and `sweep` revert in their finally block; after `apply`, run `revert`.
  if (missed.length)
    throw new Error(
      `${missed.map(([k, v]) => `${k} is ${shown[k]}, not ${v}`).join('; ')}: not measuring ${name}`,
    );
}

async function revert(name) {
  const c = candidate(name);
  const state = await readState();
  const before = state[name]?.before;
  if (!before) {
    console.log(`${name}: nothing recorded in ${args.state}, nothing to revert`);
    return;
  }
  let needsRestart = false;
  await withClient(async (client) => {
    for (const [k, b] of Object.entries(before)) {
      if (b.inAutoConf) await client.query(`ALTER SYSTEM SET ${ident(k)} = ${quote(b.value)}`);
      else await client.query(`ALTER SYSTEM RESET ${ident(k)}`);
      needsRestart ||= b.restart;
    }
    for (const sql of c.sql?.revert ?? []) await client.query(sql);
    await client.query('SELECT pg_reload_conf()');
  });
  if (needsRestart) await restart();
  await new Promise((r) => setTimeout(r, Number(args['settle-ms'])));
  delete state[name];
  await writeFile(args.state, JSON.stringify(state, null, 2));
  console.log(`reverted ${name}`);
}

function measure(label) {
  if (!command.length) throw new Error('give the measurement command after --');
  console.log(`== ${label}`);
  return new Promise((res, rej) =>
    spawn(command[0], command.slice(1), {
      stdio: 'inherit',
      env: { ...process.env, TUNING_LABEL: label },
    }).on('exit', (code) => (code === 0 ? res() : rej(new Error(`measurement exited ${code}`)))),
  );
}

async function runOne(name) {
  try {
    // Inside the try: an apply that fails after it changed something is still reverted.
    await apply(name);
    await measure(name);
  } finally {
    await revert(name);
  }
}

const [verb, arg] = positionals;
if (verb === 'list') {
  for (const [k, c] of Object.entries(catalog))
    console.log(`${k}${c.restart ? ' (restart)' : ''}: ${c.description}`);
} else if (verb === 'apply') await apply(arg);
else if (verb === 'revert') await revert(arg);
else if (verb === 'run') await runOne(arg);
else if (verb === 'sweep') {
  await measure('baseline-0');
  for (const [i, name] of arg.split(',').entries()) {
    await runOne(name);
    await measure(`baseline-${i + 1}`);
  }
} else {
  console.error('usage: tune.mjs list | apply | revert | run | sweep <candidate> ... [-- command]');
  process.exit(2);
}
