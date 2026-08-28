#!/usr/bin/env node
// One-time helper: register or wire the dedicated Scheduler GitHub App,
// store non-secret identity variables, and set the private-key secret without
// printing it. Does not reuse the Factory App.
//
// Reads org/repo/factory identity from scripts/sprint-dag/config.yaml.

import { createServer } from 'node:http';
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { REPO, APPS } from '../sprint-dag/config.mjs';

const repo = process.env.REPO ?? REPO;
const org = repo.split('/')[0];
const repoName = repo.split('/')[1];
const name = process.env.SCHEDULER_APP_NAME ?? `${repoName}-scheduler`;
const port = Number(process.env.PORT ?? 8787);
const redirect = `http://127.0.0.1:${port}/callback`;
const FACTORY_APP_ID = process.env.FACTORY_APP_ID ?? String(APPS.factory.id ?? '');
const FACTORY_APP_SLUG = process.env.FACTORY_APP_SLUG ?? APPS.factory.slug ?? '';

const manifest = {
  name,
  url: `https://github.com/${repo}`,
  description: `Dedicated scheduler for ${repo}. Owns attested state.json PRs only.`,
  redirect_url: redirect,
  hook_attributes: { url: 'https://example.com/scheduler-webhook', active: false },
  public: false,
  default_events: [],
  default_permissions: {
    metadata: 'read',
    contents: 'write',
    pull_requests: 'write',
    actions: 'write',
    administration: 'read',
    actions_variables: 'read',
  },
};

export function assertDistinctScheduler(
  app,
  factory = { id: FACTORY_APP_ID, slug: FACTORY_APP_SLUG },
) {
  if (String(app.id) === String(factory.id) || app.slug === factory.slug)
    throw new Error('Scheduler App must not reuse the Factory App');
}

function gh(args, options = {}) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
}

function opt(name) {
  const prefix = `--${name}=`;
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function githubAppJwt(appId, pem) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ iat: now - 60, exp: now + 540, iss: String(appId) }),
  ).toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  return `${header}.${payload}.${signer.sign(pem, 'base64url')}`;
}

function storageFlags() {
  try {
    gh(['api', `orgs/${org}`, '--jq', '.login']);
    return ['--org', org, '--repos', repoName];
  } catch {
    return ['--repo', repo];
  }
}

export function storeSchedulerApp(app, { initializeDryRun = true } = {}) {
  assertDistinctScheduler(app);
  const slug = app.slug;
  const bot = JSON.parse(gh(['api', `users/${slug}[bot]`]));
  const flags = storageFlags();
  gh(['variable', 'set', 'SCHEDULER_APP_ID', ...flags, '--body', String(app.id)]);
  gh(['variable', 'set', 'SCHEDULER_APP_SLUG', ...flags, '--body', slug]);
  gh(['variable', 'set', 'SCHEDULER_APP_BOT_ID', ...flags, '--body', String(bot.id)]);
  if (initializeDryRun) gh(['variable', 'set', 'SCHEDULER_DRY_RUN', ...flags, '--body', 'true']);
  gh(['variable', 'set', 'PR_VALIDATION_APP_ID', ...flags, '--body', '15368']);
  if (app.pem) {
    gh(['secret', 'set', 'SCHEDULER_APP_PRIVATE_KEY', ...flags], {
      input: app.pem,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  }
  return {
    slug,
    id: app.id,
    bot: { login: bot.login, id: bot.id },
    installUrl: `${app.html_url}/installations/new`,
  };
}

function htmlForm() {
  const orgAction = `https://github.com/organizations/${encodeURIComponent(org)}/settings/apps/new`;
  const userAction = 'https://github.com/settings/apps/new';
  const fields = `<textarea name="manifest" hidden>${JSON.stringify(manifest)}</textarea>`;
  return `<!doctype html>
<meta charset="utf-8">
<title>Register Scheduler App</title>
<body style="font:16px/1.4 system-ui;max-width:40rem;margin:2rem auto">
<h1>Create ${name}</h1>
<p>Stay signed in as an <strong>${org}</strong> owner. Confirm the App name on GitHub. This tab must stay open so the one-time code can return here.</p>
<p>Do not reuse <code>${FACTORY_APP_SLUG}</code>. After creation, install the App on <code>${repo}</code> only.</p>
<form method="post" action="${orgAction}" style="margin:1rem 0">
${fields}
<button type="submit" style="font-size:1.1rem;padding:.5rem 1rem">Create as ${org} organization App</button>
</form>
<form method="post" action="${userAction}">
${fields}
<button type="submit" style="font-size:1.1rem;padding:.5rem 1rem">Create as your user App, then install on ${repo}</button>
</form>
</body>`;
}

async function finishFromCode(code) {
  if (!code) throw new Error('manifest conversion requires a code');
  const response = await fetch(
    `https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`,
    {
      method: 'POST',
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    },
  );
  if (!response.ok) throw new Error(`manifest conversion failed (${response.status})`);
  const stored = storeSchedulerApp(await response.json());
  report(stored);
  return stored;
}

async function finishFromPem() {
  const appId = opt('app-id');
  const pemFile = opt('pem-file');
  if (!appId || !pemFile) throw new Error('--wire requires --app-id and --pem-file');
  const pem = readFileSync(resolve(pemFile), 'utf8');
  if (!pem.includes('BEGIN RSA PRIVATE KEY') && !pem.includes('BEGIN PRIVATE KEY'))
    throw new Error('pem file is not a private key');
  const jwt = githubAppJwt(appId, pem);
  const response = await fetch('https://api.github.com/app', {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${jwt}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!response.ok) throw new Error(`GitHub App lookup failed (${response.status})`);
  const app = await response.json();
  const stored = storeSchedulerApp({ ...app, pem }, { initializeDryRun: false });
  report(stored);
  return stored;
}

function report(stored) {
  process.stdout.write(
    [
      `Scheduler App registered: ${stored.slug} (${stored.id})`,
      `Bot: ${stored.bot.login} (${stored.bot.id})`,
      `Install on ${repo}: ${stored.installUrl}`,
      'Factory App still needs Actions: write in its own settings; do not reuse this App as Factory.',
      '',
    ].join('\n'),
  );
}

function startServer() {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(htmlForm());
      return;
    }
    if (url.pathname === '/callback') {
      try {
        await finishFromCode(url.searchParams.get('code'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          '<p>Scheduler App variables and private-key secret stored. You can close this tab.</p>',
        );
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(String(error.message));
        process.stderr.write(`${error.stack}\n`);
        process.exitCode = 1;
      }
      server.close();
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(port, '127.0.0.1', () => {
    process.stdout.write(
      [
        `Open http://127.0.0.1:${port}/ while signed in as an ${org} owner.`,
        `If GitHub already redirected with a code: node scripts/setup/register-scheduler-app.mjs --code=<code>`,
        `If you created the App by hand: node scripts/setup/register-scheduler-app.mjs --wire --app-id=<id> --pem-file=<path>`,
        '',
      ].join('\n'),
    );
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const argv = new Set(process.argv.slice(2));
  if (opt('code')) {
    finishFromCode(opt('code')).catch((error) => {
      console.error(error.stack);
      process.exitCode = 1;
    });
  } else if (argv.has('--wire')) {
    finishFromPem().catch((error) => {
      console.error(error.stack);
      process.exitCode = 1;
    });
  } else {
    startServer();
  }
}
