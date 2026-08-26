#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '../..');
const TASKS = 'docs/sprints/001-agent-db-canonical-implementation/tasks';
const EVIDENCE = `${TASKS}/phase-0/evidence`;
const defaults = {
  root: ROOT,
  tasks: TASKS,
  authority: 'docs/normative-manifest.json',
  policy: `${EVIDENCE}/001t-stage-policy-seed.json`,
  map: `${EVIDENCE}/001x-final-stage-map.json`,
  profiles: `${EVIDENCE}/001w-capability-profile-operations.json`,
  output: 'docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json',
  check: false,
};

const idPattern = /^(?:00[1-9][A-Z]{1,2}(?:-[A-Z])?|[A-G]-(?:\d{3}|[A-Z]+-\d{3}))$/;
const shaPattern = /^[a-f0-9]{64}$/;
const lexical = (a, b) => a.localeCompare(b, 'en');
const sortedUnique = (values) => [...new Set(values)].sort(lexical);
const digest = (value) => createHash('sha256').update(value).digest('hex');
const posix = (path) => path.split(sep).join('/');

function fail(file, field, message) {
  throw new Error(`${file}: ${field}: ${message}`);
}

function scalar(text, file, field) {
  const value = text.trim();
  if (value === 'null' || value === '~') return null;
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+$/.test(value)) return Number(value);
  if (value === '[]') return [];
  if (value.startsWith('[') && value.endsWith(']')) {
    const body = value.slice(1, -1).trim();
    if (!body) return [];
    return body.split(',').map((part) => scalar(part, file, field));
  }
  if (
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('"') && value.endsWith('"'))
  ) {
    if (value[0] === '"') {
      try {
        return JSON.parse(value);
      } catch {
        fail(file, field, 'invalid quoted string');
      }
    }
    return value.slice(1, -1).replaceAll("''", "'");
  }
  if (!value || /[{}]/.test(value)) fail(file, field, 'unsupported or empty YAML value');
  return value;
}

// Ticket frontmatter deliberately uses a small YAML subset: mappings, scalars, and scalar lists.
function parseFrontmatter(source, file) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!match) {
    if (source.startsWith('---'))
      fail(file, 'frontmatter', 'missing or malformed closing delimiter');
    return null;
  }
  const root = {};
  let container = root;
  let parentKey = null;
  for (const [index, raw] of match[1].split(/\r?\n/).entries()) {
    if (!raw.trim() || raw.trimStart().startsWith('#')) continue;
    const list = raw.match(/^  -\s+(.+)$/);
    if (list) {
      if (!parentKey || !Array.isArray(root[parentKey]))
        fail(file, `frontmatter line ${index + 2}`, 'unexpected list item');
      root[parentKey].push(scalar(list[1], file, parentKey));
      continue;
    }
    const nested = raw.match(/^  ([A-Za-z][A-Za-z0-9]*):\s*(.+)$/);
    if (nested) {
      if (!parentKey || typeof root[parentKey] !== 'object' || Array.isArray(root[parentKey]))
        fail(file, `frontmatter line ${index + 2}`, 'unexpected nested field');
      root[parentKey][nested[1]] = scalar(nested[2], file, `${parentKey}.${nested[1]}`);
      continue;
    }
    const property = raw.match(/^([A-Za-z][A-Za-z0-9]*):(?:\s*(.*))$/);
    if (!property) fail(file, `frontmatter line ${index + 2}`, 'malformed YAML');
    const [, key, text] = property;
    if (Object.hasOwn(root, key)) fail(file, key, 'duplicate field');
    if (text === '') root[key] = key === 'authority' ? {} : [];
    else root[key] = scalar(text, file, key);
    parentKey = key;
    container = root;
  }
  void container;
  return { data: root, body: source.slice(match[0].length) };
}

function required(data, key, type, file) {
  if (!Object.hasOwn(data, key)) fail(file, key, 'missing required field');
  const value = data[key];
  const actual = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (actual !== type) fail(file, key, `expected ${type}, got ${actual}`);
  return value;
}

function stringArray(data, key, file) {
  const value = required(data, key, 'array', file);
  value.forEach((item, index) => {
    if (typeof item !== 'string' || !item.trim())
      fail(file, `${key}[${index}]`, 'expected a non-empty string');
    if (item !== item.trim()) fail(file, `${key}[${index}]`, 'must be normalized');
  });
  if (new Set(value).size !== value.length) fail(file, key, 'values must be unique');
  return [...value].sort(lexical);
}

async function json(path, label) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    throw new Error(`${label} (${path}): invalid or unreadable JSON: ${error.message}`);
  }
}

async function markdownFiles(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) result.push(...(await markdownFiles(path)));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) result.push(path);
  }
  return result.sort(lexical);
}

function validateTicket(parsed, absolute, options, authority) {
  const file = posix(relative(options.root, absolute));
  const d = parsed.data;
  const id = required(d, 'id', 'string', file);
  if (!idPattern.test(id)) fail(file, 'id', `invalid ticket ID ${id}`);
  const heading = parsed.body.match(/^#\s+([^:\s]+):/m)?.[1];
  if (heading !== id) fail(file, 'heading', `expected ${id}, got ${heading ?? 'none'}`);
  const filename = absolute.split(sep).at(-1).toLowerCase();
  const relocatedPrefix = /^[A-G]-[A-Z]+-\d{3}$/.test(id)
    ? `${required(d, 'phase', 'string', file).toLowerCase()}-${id.split('-').slice(1).join('-').toLowerCase()}-`
    : `${id.toLowerCase()}-`;
  const identityPrefix = `${id.toLowerCase()}-`;
  if (!filename.startsWith(identityPrefix) && !filename.startsWith(relocatedPrefix))
    fail(file, 'filename', `expected prefix ${identityPrefix}`);
  const phase = required(d, 'phase', 'string', file);
  const stage = d.stage;
  if (
    !Object.hasOwn(d, 'stage') ||
    (stage !== null && (!Number.isInteger(stage) || stage < 0 || stage > 7))
  )
    fail(file, 'stage', 'expected null or integer 0..7');
  const executionPhase = required(d, 'executionPhase', 'string', file);
  const kind = required(d, 'kind', 'string', file);
  const optional = required(d, 'optional', 'boolean', file);
  const profile = required(d, 'profile', 'string', file);
  const controlPlane = required(d, 'controlPlane', 'boolean', file);
  const executionMode = required(d, 'executionMode', 'string', file);
  const dispatchable = required(d, 'dispatchable', 'boolean', file);
  const dependencies = stringArray(d, 'dependencies', file);
  stringArray(d, 'unlocks', file); // syntax checked, deliberately not authoritative
  const parent = d.parent;
  if (!Object.hasOwn(d, 'parent') || (parent !== null && typeof parent !== 'string'))
    fail(file, 'parent', 'expected string or null');
  const parentScheduling = required(d, 'parentScheduling', 'string', file);
  const requiredLeaves = stringArray(d, 'requiredLeaves', file);
  const gateMemberships = stringArray(d, 'gateMemberships', file);
  const resources = stringArray(d, 'resources', file);
  const migrationSlot = d.migrationSlot;
  if (
    !Object.hasOwn(d, 'migrationSlot') ||
    (migrationSlot !== null && typeof migrationSlot !== 'string')
  )
    fail(file, 'migrationSlot', 'expected string or null');
  const ticketAuthority = required(d, 'authority', 'object', file);
  const version = required(ticketAuthority, 'version', 'string', `${file}: authority`);
  const checksum = required(ticketAuthority, 'checksum', 'string', `${file}: authority`);
  if (!shaPattern.test(checksum)) fail(file, 'authority.checksum', 'expected lowercase SHA-256');
  if (version !== authority.version || checksum !== authority.sha256)
    fail(file, 'authority', 'does not match canonical authority');
  if (phase === '0') {
    if (
      stage !== null ||
      profile !== 'control-plane' ||
      controlPlane !== true ||
      dispatchable !== false
    )
      fail(
        file,
        'classification',
        'Phase 0 requires null stage, control-plane profile, controlPlane true, and dispatchable false',
      );
  } else if (!/^[A-G]$/.test(phase)) fail(file, 'phase', 'expected 0 or A..G');
  else if (controlPlane) fail(file, 'controlPlane', 'A-G tasks must be false');
  if (
    dispatchable &&
    (!/^[A-G]$/.test(phase) ||
      executionMode !== 'agent' ||
      requiredLeaves.length ||
      ['aggregate', 'gate'].includes(kind))
  )
    fail(file, 'dispatchable', 'true is allowed only for A-G agent leaves without required leaves');
  if (['aggregate', 'gate'].includes(kind) && dispatchable)
    fail(file, 'dispatchable', `${kind} tasks must be false`);
  if (!new Set(['none', 'aggregate', 'informational']).has(parentScheduling))
    fail(file, 'parentScheduling', 'expected none, aggregate, or informational');
  return {
    id,
    phase,
    stage,
    executionPhase,
    kind,
    optional,
    profile,
    controlPlane,
    authority: { version, checksum },
    executionMode,
    dispatchable,
    dependencies,
    parent,
    parentScheduling,
    requiredLeaves,
    gateMemberships,
    resources,
    migrationSlot,
    source: file,
    unlocks: [],
  };
}

function validatePolicy(document, file, authority) {
  const policy = document?.policy;
  if (!policy || typeof policy !== 'object') fail(file, 'policy', 'missing object');
  if (typeof policy.version !== 'string') fail(file, 'policy.version', 'expected string');
  if (policy.canonicalVersion !== authority.version || policy.canonicalSha256 !== authority.sha256)
    fail(file, 'policy.canonical', 'does not match canonical authority');
  if (!Array.isArray(policy.stages) || !Array.isArray(policy.profiles))
    fail(file, 'policy', 'stages and profiles must be arrays');
  const stages = policy.stages.map((s, index) => {
    if (s?.stage !== index || typeof s.name !== 'string' || typeof s.gateId !== 'string')
      fail(file, `policy.stages[${index}]`, 'must be ordered Stage 0..N with name and gateId');
    return { stage: s.stage, name: s.name, gateId: s.gateId };
  });
  if (stages.length !== 8) fail(file, 'policy.stages', 'expected canonical Stages 0..7');
  const profiles = policy.profiles.map((p, index) => {
    if (
      !p ||
      typeof p.id !== 'string' ||
      typeof p.optional !== 'boolean' ||
      typeof p.rule !== 'string'
    )
      fail(file, `policy.profiles[${index}]`, 'expected id, optional, and rule');
    return { id: p.id, optional: p.optional, rule: p.rule };
  });
  if (new Set(profiles.map((p) => p.id)).size !== profiles.length)
    fail(file, 'policy.profiles', 'duplicate profile ID');
  return { version: policy.version, stages, profiles };
}

export async function compileManifest(input = {}) {
  const options = { ...defaults, ...input };
  options.root = resolve(options.root);
  for (const key of ['tasks', 'authority', 'policy', 'map', 'profiles', 'output'])
    options[key] = resolve(options.root, options[key]);
  const authorityDoc = await json(options.authority, 'authority');
  const authority = authorityDoc?.canonicalSpecification;
  if (
    !authority ||
    typeof authority.version !== 'string' ||
    !shaPattern.test(authority.sha256 ?? '')
  )
    fail(options.authority, 'canonicalSpecification', 'requires version and lowercase SHA-256');
  const policyDoc = await json(options.policy, 'stage policy');
  const policy = validatePolicy(policyDoc, options.policy, authority);
  const mapDoc = await json(options.map, 'final map');
  const profileDoc = await json(options.profiles, 'profile evidence');
  if (profileDoc?.ticketId !== '001W' || typeof profileDoc.policyVersion !== 'string')
    fail(options.profiles, 'profile evidence', 'expected 001W ticketId and policyVersion');
  if (profileDoc.policyVersion !== policy.version)
    fail(options.profiles, 'policyVersion', 'does not match 001T policy version');

  const tasks = {};
  for (const path of await markdownFiles(options.tasks)) {
    const source = await readFile(path, 'utf8');
    const parsed = parseFrontmatter(source, posix(relative(options.root, path)));
    if (!parsed) continue; // index/non-ticket Markdown is excluded by the ticket contract
    const task = validateTicket(parsed, path, options, authority);
    if (tasks[task.id])
      fail(task.source, 'id', `duplicate ID also used by ${tasks[task.id].source}`);
    tasks[task.id] = task;
  }
  const agTasks = Object.values(tasks).filter((task) => /^[A-G]$/.test(task.phase));
  if (!Array.isArray(mapDoc?.tasks) || !Array.isArray(mapDoc?.gates))
    fail(options.map, 'tasks/gates', 'expected arrays');
  const assignments = new Map();
  for (const [index, entry] of mapDoc.tasks.entries()) {
    if (!entry || typeof entry.id !== 'string')
      fail(options.map, `tasks[${index}].id`, 'expected string');
    if (assignments.has(entry.id))
      fail(options.map, `tasks[${index}].id`, `duplicate mapping for ${entry.id}`);
    assignments.set(entry.id, entry);
  }
  for (const task of agTasks) {
    const entry = assignments.get(task.id);
    if (!entry) fail(options.map, `tasks.${task.id}`, `missing mapping for ${task.source}`);
    if (entry.path !== task.source)
      fail(options.map, `tasks.${task.id}.path`, `stale path; expected ${task.source}`);
    for (const key of ['stage', 'profile', 'optional'])
      if (entry[key] !== task[key])
        fail(task.source, key, `does not match 001X (${JSON.stringify(entry[key])})`);
    assignments.delete(task.id);
  }
  if (assignments.size)
    fail(
      options.map,
      'tasks',
      `extra/stale mappings: ${[...assignments.keys()].sort(lexical).join(', ')}`,
    );

  const profileEntries = [
    {
      id: 'control-plane',
      optional: false,
      rule: 'Reserved compiler control-plane tasks.',
      selectable: false,
    },
    ...policy.profiles.map((p) => ({ ...p, selectable: true })),
  ];
  const profiles = {};
  for (const p of profileEntries.sort((a, b) => lexical(a.id, b.id)))
    profiles[p.id] = {
      id: p.id,
      version: policy.version,
      optional: p.optional,
      selectable: p.selectable,
      selectionRequired: p.selectable && p.optional,
      rule: p.rule,
    };
  for (const task of Object.values(tasks))
    if (!profiles[task.profile]) fail(task.source, 'profile', `undeclared profile ${task.profile}`);

  const edges = [];
  for (const task of Object.values(tasks)) {
    for (const from of task.dependencies) edges.push({ from, to: task.id, type: 'dependency' });
    for (const from of task.requiredLeaves) edges.push({ from, to: task.id, type: 'requiredLeaf' });
    for (const to of task.gateMemberships)
      edges.push({ from: task.id, to, type: 'gateMembership' });
    if (task.parent !== null && task.parentScheduling === 'aggregate')
      edges.push({ from: task.id, to: task.parent, type: 'aggregateParent' });
  }
  edges.sort((a, b) => lexical(`${a.from}\0${a.to}\0${a.type}`, `${b.from}\0${b.to}\0${b.type}`));
  for (const edge of edges) if (tasks[edge.from]) tasks[edge.from].unlocks.push(edge.to);
  for (const task of Object.values(tasks)) task.unlocks = sortedUnique(task.unlocks);

  const gateMap = new Map();
  for (const [index, gate] of mapDoc.gates.entries()) {
    if (!gate || typeof gate.id !== 'string' || !Number.isInteger(gate.stage))
      fail(options.map, `gates[${index}]`, 'requires id and integer stage');
    if (gateMap.has(gate.id)) fail(options.map, `gates[${index}].id`, 'duplicate gate');
    gateMap.set(gate.id, gate);
  }
  const gates = {};
  for (const gateId of [...gateMap.keys()].sort(lexical)) {
    const mapped = gateMap.get(gateId);
    const task = tasks[gateId];
    if (!task || task.kind !== 'gate' || task.dispatchable)
      fail(options.map, `gates.${gateId}`, 'must identify a non-dispatchable gate task');
    if (mapped.path !== task.source || mapped.stage !== task.stage)
      fail(options.map, `gates.${gateId}`, 'path/stage does not match gate task');
    gates[gateId] = {
      id: gateId,
      stage: task.stage,
      profile: task.profile,
      members: sortedUnique(
        edges.filter((e) => e.type === 'gateMembership' && e.to === gateId).map((e) => e.from),
      ),
      requiredLeaves: [...task.requiredLeaves],
      dispatchable: false,
    };
  }
  const stages = policy.stages.map((stage) => {
    const mapped = [...gateMap.values()].find((gate) => gate.stage === stage.stage);
    if (!mapped || mapped.id !== stage.gateId)
      fail(options.map, `gates.stage.${stage.stage}`, `expected policy gate ${stage.gateId}`);
    return {
      ...stage,
      profiles: sortedUnique(
        mapDoc.tasks.filter((task) => task.stage === stage.stage).map((task) => task.profile),
      ),
    };
  });
  const orderedTasks = {};
  for (const id of Object.keys(tasks).sort(lexical)) orderedTasks[id] = tasks[id];
  const normalizedInputs = {
    authority: { version: authority.version, sha256: authority.sha256 },
    policy: policyDoc.policy,
    finalMap: mapDoc,
    profileEvidence: profileDoc,
    tasks: orderedTasks,
  };
  const summary = {
    taskCount: Object.keys(orderedTasks).length,
    edgeCount: edges.length,
    dependencyEdgeCount: edges.filter((edge) => edge.type === 'dependency').length,
    gateCount: Object.keys(gates).length,
    profileCount: Object.keys(profiles).length,
  };
  return {
    manifestVersion: 1,
    canonicalAuthorityVersion: authority.version,
    canonicalAuthorityChecksum: authority.sha256,
    sourceDigest: digest(JSON.stringify(normalizedInputs)),
    stages,
    profiles,
    tasks: orderedTasks,
    edges,
    gates,
    summary,
  };
}

function argumentsFrom(argv) {
  const result = { ...defaults };
  const aliases = {
    'task-root': 'tasks',
    'tasks-root': 'tasks',
    'normative-manifest': 'authority',
    'stage-policy': 'policy',
    'final-map': 'map',
    'profile-evidence': 'profiles',
  };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--check') {
      result.check = true;
      continue;
    }
    if (!arg.startsWith('--')) throw new Error(`unknown argument: ${arg}`);
    const [raw, inline] = arg.slice(2).split('=', 2);
    const key = aliases[raw] ?? raw;
    if (!Object.hasOwn(defaults, key) || key === 'check')
      throw new Error(`unknown option: --${raw}`);
    const value = inline ?? argv[++index];
    if (!value) throw new Error(`--${raw} requires a path`);
    result[key] = value;
  }
  return result;
}

export async function run(argv = process.argv.slice(2)) {
  const options = argumentsFrom(argv);
  const manifest = await compileManifest(options);
  const output = resolve(options.root, options.output);
  if (options.check) {
    let current;
    try {
      current = await readFile(output, 'utf8');
    } catch {
      throw new Error(`${output}: output is missing`);
    }
    if (JSON.stringify(JSON.parse(current)) !== JSON.stringify(manifest))
      throw new Error(`${output}: output is stale; run the compiler`);
    return;
  }
  const { format } = await import('prettier');
  const bytes = await format(JSON.stringify(manifest), {
    parser: 'json',
    printWidth: 100,
    endOfLine: 'lf',
  });
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp-${process.pid}-${Date.now()}`;
  try {
    await writeFile(temporary, bytes, { flag: 'wx' });
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    console.error(`sprint manifest compilation failed: ${error.message}`);
    process.exitCode = 1;
  });
}
