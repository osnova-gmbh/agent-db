import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');

function parseYaml(text) {
  const result = {};
  const stack = [{ indent: -1, obj: result }];
  for (const raw of text.split('\n')) {
    if (!raw.trim() || raw.trimStart().startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    const line = raw.trim();
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    const parent = stack[stack.length - 1].obj;
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
    if (!match) continue;
    const [, key, value] = match;
    if (!value) {
      parent[key] = {};
      stack.push({ indent, obj: parent[key] });
    } else {
      parent[key] = parseScalar(value);
    }
  }
  return result;
}

function parseScalar(raw) {
  const v = raw.replace(/#.*$/, '').trim();
  if (v === 'null' || v === '~') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+$/.test(v)) return Number(v);
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
    return v.slice(1, -1);
  return v;
}

const raw = readFileSync(resolve(import.meta.dirname, 'config.yaml'), 'utf8');
const config = parseYaml(raw);

export const ORG = config.organization;
export const REPO_NAME = config.repository;
export const REPO = `${ORG}/${REPO_NAME}`;
export const SPRINT_ID = config.sprint?.id;
export const SPRINT_NAME = config.sprint?.name;
export const SPRINT_ROOT = config.sprint?.root;

export const PATHS = {
  tasks: config.paths?.tasks,
  manifest: config.paths?.manifest,
  state: config.paths?.state,
  evidence: config.paths?.evidence,
  dispatchLog: config.paths?.dispatch_log,
};

export const COMPILER = {
  authority: config.compiler?.authority,
  policy: config.compiler?.policy,
  map: config.compiler?.map,
  profiles: config.compiler?.profiles,
};

export const SCHEDULER = {
  maxConcurrent: config.scheduler?.max_concurrent ?? 5,
  cron: config.scheduler?.cron,
  branchPattern: config.scheduler?.branch_pattern,
  workflow: config.scheduler?.workflow,
  dryRunVariable: config.scheduler?.dry_run_variable ?? 'SCHEDULER_DRY_RUN',
};

export const APPS = {
  factory: config.apps?.factory ?? {},
  scheduler: config.apps?.scheduler ?? {},
};

export const OWNER = config.owner;
export const ROOT_DIR = ROOT;

export function resolvePath(relative) {
  return resolve(ROOT, relative);
}

export default config;
