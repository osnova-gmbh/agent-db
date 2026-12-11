// Pure OpenAPI breaking-change comparison (no I/O, no network, deterministic).
// Findings are stable strings so they can be listed in an allowlist.

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
const MAX_DEPTH = 40; // ref-hop limit

function resolve(doc, schema) {
  let current = schema;
  for (let hops = 0; current && typeof current === 'object' && current.$ref; hops += 1) {
    if (hops > MAX_DEPTH) return undefined;
    const ref = current.$ref;
    if (typeof ref !== 'string' || !ref.startsWith('#/')) return current;
    current = ref
      .slice(2)
      .split('/')
      .reduce((node, part) => node?.[part.replace(/~1/g, '/').replace(/~0/g, '~')], doc);
  }
  return current;
}

function typesOf(schema) {
  if (schema.type === undefined) return undefined;
  return (Array.isArray(schema.type) ? [...schema.type] : [schema.type]).sort();
}

function compareSchema(ctx, oldSchema, newSchema, where, side, seen) {
  const a = resolve(ctx.oldDoc, oldSchema);
  const b = resolve(ctx.newDoc, newSchema);
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return;
  const pair =
    oldSchema?.$ref || newSchema?.$ref ? `${oldSchema?.$ref}|${newSchema?.$ref}` : undefined;
  if (pair && seen.has(pair)) return; // recursive schema: already on the current path
  if (pair) seen = new Set([...seen, pair]);
  if (where.length > 2000) return;

  const oldTypes = typesOf(a);
  const newTypes = typesOf(b);
  if (oldTypes && newTypes) {
    const changed =
      side === 'response'
        ? oldTypes.join() !== newTypes.join()
        : oldTypes.some((type) => !newTypes.includes(type));
    if (changed) {
      const kind =
        side === 'response' ? 'response-field-type-changed' : 'request-field-type-narrowed';
      ctx.found.add(`${kind} ${where}: ${oldTypes.join('|')} -> ${newTypes.join('|')}`);
    }
  }
  if (Array.isArray(a.enum) && Array.isArray(b.enum)) {
    const kept = new Set(b.enum.map((value) => JSON.stringify(value)));
    for (const value of a.enum) {
      if (!kept.has(JSON.stringify(value))) {
        ctx.found.add(`enum-narrowed ${where}: ${JSON.stringify(value)} removed`);
      }
    }
  } else if (Array.isArray(b.enum) && !Array.isArray(a.enum) && side === 'request') {
    ctx.found.add(`enum-narrowed ${where}: enum constraint added`);
  }

  const oldProps = a.properties ?? {};
  const newProps = b.properties ?? {};
  const oldRequired = new Set(a.required ?? []);
  for (const name of Object.keys(oldProps)) {
    const field = `${where}.${name}`;
    if (!(name in newProps)) {
      if (side === 'response') ctx.found.add(`response-field-removed ${field}`);
      continue;
    }
    compareSchema(ctx, oldProps[name], newProps[name], field, side, seen);
  }
  if (side === 'request') {
    for (const name of b.required ?? []) {
      if (!oldRequired.has(name)) ctx.found.add(`request-field-newly-required ${where}.${name}`);
    }
  }
  if (a.items && b.items) compareSchema(ctx, a.items, b.items, `${where}[]`, side, seen);
  for (const combinator of ['allOf', 'anyOf', 'oneOf']) {
    const oldList = a[combinator];
    const newList = b[combinator];
    if (!Array.isArray(oldList) || !Array.isArray(newList)) continue;
    const shared = Math.min(oldList.length, newList.length);
    for (let index = 0; index < shared; index += 1) {
      compareSchema(
        ctx,
        oldList[index],
        newList[index],
        `${where}<${combinator}${index}>`,
        side,
        seen,
      );
    }
  }
}

function jsonSchemaOf(content) {
  return content?.['application/json']?.schema;
}

function compareOperation(ctx, label, oldOp, newOp) {
  if (oldOp.operationId !== newOp.operationId) {
    ctx.found.add(`operationId-changed ${label}: ${oldOp.operationId} -> ${newOp.operationId}`);
  }
  const oldBody = jsonSchemaOf(resolve(ctx.oldDoc, oldOp.requestBody)?.content);
  const newBody = jsonSchemaOf(resolve(ctx.newDoc, newOp.requestBody)?.content);
  if (!oldOp.requestBody?.required && newOp.requestBody?.required && oldOp.requestBody) {
    ctx.found.add(`request-body-newly-required ${label}`);
  }
  if (oldBody && newBody)
    compareSchema(ctx, oldBody, newBody, `${label} body`, 'request', new Set());
  const oldParams = new Map((oldOp.parameters ?? []).map((p) => [`${p.in}:${p.name}`, p]));
  for (const param of newOp.parameters ?? []) {
    const before = oldParams.get(`${param.in}:${param.name}`);
    if (param.required && !before?.required) {
      ctx.found.add(`request-param-newly-required ${label} ${param.in}:${param.name}`);
    }
  }
  for (const [status, oldResponse] of Object.entries(oldOp.responses ?? {})) {
    const newResponse = newOp.responses?.[status];
    if (!newResponse) {
      ctx.found.add(`response-removed ${label} ${status}`);
      continue;
    }
    const before = jsonSchemaOf(resolve(ctx.oldDoc, oldResponse)?.content);
    const after = jsonSchemaOf(resolve(ctx.newDoc, newResponse)?.content);
    if (before && after)
      compareSchema(ctx, before, after, `${label} ${status}`, 'response', new Set());
  }
}

export function findBreakingChanges(baseline, current) {
  const ctx = { oldDoc: baseline, newDoc: current, found: new Set() };
  for (const [path, oldItem] of Object.entries(baseline.paths ?? {})) {
    const newItem = current.paths?.[path];
    if (!newItem) {
      ctx.found.add(`path-removed ${path}`);
      continue;
    }
    for (const method of METHODS) {
      if (!oldItem[method]) continue;
      const label = `${method.toUpperCase()} ${path}`;
      if (!newItem[method]) ctx.found.add(`operation-removed ${label}`);
      else compareOperation(ctx, label, oldItem[method], newItem[method]);
    }
  }
  return [...ctx.found].sort();
}

/** Split findings by an allowlist of `{change, reason}` entries. */
export function applyAllowlist(findings, allowlist) {
  const entries = allowlist?.allow ?? [];
  const problems = [];
  const allowed = new Map();
  for (const [index, entry] of entries.entries()) {
    if (
      typeof entry?.change !== 'string' ||
      typeof entry?.reason !== 'string' ||
      !entry.reason.trim()
    ) {
      problems.push(`allowlist entry ${index} needs a "change" and a non-empty "reason"`);
    } else allowed.set(entry.change, entry.reason);
  }
  const blocking = findings.filter((finding) => !allowed.has(finding));
  for (const change of [...allowed.keys()].sort()) {
    if (!findings.includes(change)) problems.push(`stale allowlist entry: ${change}`);
  }
  return { blocking, problems };
}
