#!/usr/bin/env node
// One-time 001N helper: register the dedicated Scheduler GitHub App via the
// manifest flow, store non-secret identity variables, and set the private-key
// secret without printing it. Does not reuse the Factory App.

import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';

const repo = process.env.REPO ?? 'osnova-gmbh/agent-db';
const org = repo.split('/')[0];
const name = process.env.SCHEDULER_APP_NAME ?? 'agent-db-scheduler';
const port = Number(process.env.PORT ?? 8787);
const redirect = `http://127.0.0.1:${port}/callback`;

const manifest = {
  name,
  url: `https://github.com/${repo}`,
  description: 'Dedicated Sprint 001 scheduler. Owns attested state.json PRs only.',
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
  },
};

function gh(args, options = {}) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
}

function htmlForm() {
  const action = `https://github.com/organizations/${encodeURIComponent(org)}/settings/apps/new`;
  return `<!doctype html><meta charset="utf-8"><title>Register Scheduler App</title>
<body>
<p>Confirm the GitHub App name, then continue. This tab will return here with credentials.</p>
<form id="f" method="post" action="${action}">
<textarea name="manifest" hidden>${JSON.stringify(manifest)}</textarea>
<button type="submit">Create ${name}</button>
</form>
<script>document.getElementById('f').submit()</script>
</body>`;
}

async function finish(code) {
  const response = await fetch(
    `https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`,
    {
      method: 'POST',
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    },
  );
  if (!response.ok) throw new Error(`manifest conversion failed (${response.status})`);
  const app = await response.json();
  const slug = app.slug;
  const bot = JSON.parse(gh(['api', `users/${slug}[bot]`]));
  gh(['variable', 'set', 'SCHEDULER_APP_ID', '--repo', repo, '--body', String(app.id)]);
  gh(['variable', 'set', 'SCHEDULER_APP_SLUG', '--repo', repo, '--body', slug]);
  gh(['variable', 'set', 'SCHEDULER_APP_BOT_ID', '--repo', repo, '--body', String(bot.id)]);
  gh(['secret', 'set', 'SCHEDULER_APP_PRIVATE_KEY', '--repo', repo], {
    input: app.pem,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  process.stdout.write(
    [
      `Scheduler App registered: ${slug} (${app.id})`,
      `Bot: ${bot.login} (${bot.id})`,
      `Install on ${repo}: ${app.html_url}/installations/new`,
      'Factory App still needs Actions: write in its own settings; do not reuse this App as Factory.',
      '',
    ].join('\n'),
  );
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(htmlForm());
    return;
  }
  if (url.pathname === '/callback') {
    try {
      await finish(url.searchParams.get('code'));
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Scheduler App variables and private-key secret stored. You can close this tab.');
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
  process.stdout.write(`Open http://127.0.0.1:${port}/ while signed in as an ${org} owner.\n`);
});
