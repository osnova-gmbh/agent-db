import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

export const BREAKING_CODES = [
  'path-removed',
  'operation-removed',
  'operation-id-changed',
  'parameter-newly-required',
  'request-field-newly-required',
  'request-type-narrowed',
  'request-enum-narrowed',
  'request-variant-removed',
  'request-body-newly-required',
  'response-removed',
  'response-field-removed',
  'response-type-changed',
  'response-enum-narrowed',
  'response-variant-added',
];

function typesOf(schema) {
  if (schema.type === undefined) return null;
  return Array.isArray(schema.type) ? [...schema.type] : [schema.type];
}

function enumOf(schema) {
  if (Array.isArray(schema.enum)) return schema.enum;
  if ('const' in schema) return [schema.const];
  return null;
}

function resolve(doc, schema) {
  let current = schema;
  const seen = new Set();
  while (current && typeof current === 'object' && typeof current.$ref === 'string') {
    if (seen.has(current.$ref)) return {};
    seen.add(current.$ref);
    const ref = current.$ref;
    if (!ref.startsWith('#/')) return {};
    let target = doc;
    for (const part of ref.slice(2).split('/')) {
      target = target?.[part.replaceAll('~1', '/').replaceAll('~0', '~')];
    }
    current = target;
  }
  return current && typeof current === 'object' ? current : {};
}

function refName(schema) {
  return schema && typeof schema === 'object' && typeof schema.$ref === 'string'
    ? schema.$ref
    : null;
}

/**
 * Compares two schemas. `mode` is 'request' (the client sends it) or 'response'
 * (the client receives it). Findings are pushed to `out`.
 */
function compareSchema(ctx, base, cur, mode, location, out, visited) {
  const baseRef = refName(base);
  const curRef = refName(cur);
  if (baseRef !== null || curRef !== null) {
    const key = `${mode}|${baseRef}|${curRef}|${location.split('#')[0]}`;
    const pair = `${baseRef ?? ''}=>${curRef ?? ''}`;
    if (baseRef !== null && curRef !== null) {
      const visitKey = `${mode}|${pair}`;
      if (visited.has(visitKey)) return;
      visited.add(visitKey);
    } else if (visited.has(key)) {
      return;
    }
  }
  const b = resolve(ctx.base, base);
  const c = resolve(ctx.cur, cur);
  const req = mode === 'request';

  const bt = typesOf(b);
  const ct = typesOf(c);
  if (bt && ct) {
    if (req) {
      const lost = bt.filter((t) => !ct.includes(t) && !(t === 'integer' && ct.includes('number')));
      if (lost.length > 0) {
        out.push({
          code: 'request-type-narrowed',
          location,
          message: `accepted type(s) ${lost.sort().join(', ')} no longer accepted`,
        });
      }
    } else {
      const added = ct.filter(
        (t) => !bt.includes(t) && !(t === 'integer' && bt.includes('number')),
      );
      if (added.length > 0) {
        out.push({
          code: 'response-type-changed',
          location,
          message: `returned type changed from ${bt.join('|')} to ${ct.join('|')}`,
        });
      }
    }
  } else if (bt && !ct && !req) {
    // Response became unconstrained: consumers can no longer rely on the type.
    out.push({
      code: 'response-type-changed',
      location,
      message: `returned type ${bt.join('|')} is no longer declared`,
    });
  }

  const be = enumOf(b);
  const ce = enumOf(c);
  if (be) {
    const keep = ce ? new Set(ce.map((v) => JSON.stringify(v))) : null;
    const removed = keep ? be.filter((v) => !keep.has(JSON.stringify(v))) : [];
    if (removed.length > 0) {
      out.push({
        code: req ? 'request-enum-narrowed' : 'response-enum-narrowed',
        location,
        message: `enum value(s) ${removed
          .map((v) => JSON.stringify(v))
          .sort()
          .join(', ')} removed`,
      });
    }
  }

  const bp = b.properties ?? {};
  const cp = c.properties ?? {};
  const bReq = new Set(b.required ?? []);
  const cReq = c.required ?? [];
  if (req) {
    for (const name of [...cReq].sort()) {
      if (!bReq.has(name)) {
        out.push({
          code: 'request-field-newly-required',
          location: `${location}/properties/${name}`,
          message: `field ${name} is newly required`,
        });
      }
    }
  } else {
    for (const name of Object.keys(bp).sort()) {
      if (!(name in cp)) {
        out.push({
          code: 'response-field-removed',
          location: `${location}/properties/${name}`,
          message: `field ${name} was removed`,
        });
      }
    }
  }
  for (const name of Object.keys(bp).sort()) {
    if (name in cp) {
      compareSchema(ctx, bp[name], cp[name], mode, `${location}/properties/${name}`, out, visited);
    }
  }

  if (b.items && c.items && !Array.isArray(b.items) && !Array.isArray(c.items)) {
    compareSchema(ctx, b.items, c.items, mode, `${location}/items`, out, visited);
  }
  if (
    b.additionalProperties &&
    typeof b.additionalProperties === 'object' &&
    c.additionalProperties &&
    typeof c.additionalProperties === 'object'
  ) {
    compareSchema(
      ctx,
      b.additionalProperties,
      c.additionalProperties,
      mode,
      `${location}/additionalProperties`,
      out,
      visited,
    );
  }

  for (const keyword of ['allOf', 'anyOf', 'oneOf']) {
    const bv = b[keyword];
    const cv = c[keyword];
    if (!Array.isArray(bv) || !Array.isArray(cv)) continue;
    if (keyword !== 'allOf') {
      if (req && cv.length < bv.length) {
        out.push({
          code: 'request-variant-removed',
          location: `${location}/${keyword}`,
          message: `${keyword} shrank from ${bv.length} to ${cv.length} variants`,
        });
      }
      if (!req && cv.length > bv.length) {
        out.push({
          code: 'response-variant-added',
          location: `${location}/${keyword}`,
          message: `${keyword} grew from ${bv.length} to ${cv.length} variants`,
        });
      }
    }
    for (let i = 0; i < Math.min(bv.length, cv.length); i += 1) {
      compareSchema(ctx, bv[i], cv[i], mode, `${location}/${keyword}/${i}`, out, visited);
    }
  }
}

function jsonSchemaOf(content) {
  return content?.['application/json']?.schema;
}

function paramKey(doc, p) {
  const r = resolve(doc, p);
  return `${r.in}:${r.name}`;
}

function compareOperation(ctx, label, base, cur, out) {
  if (base.operationId !== cur.operationId) {
    out.push({
      code: 'operation-id-changed',
      location: label,
      message: `operationId changed from ${JSON.stringify(base.operationId)} to ${JSON.stringify(cur.operationId)}`,
    });
  }
  const baseParams = new Map((base.parameters ?? []).map((p) => [paramKey(ctx.base, p), p]));
  for (const p of cur.parameters ?? []) {
    const key = paramKey(ctx.cur, p);
    const before = baseParams.get(key);
    const required = resolve(ctx.cur, p).required === true;
    const wasRequired = before ? resolve(ctx.base, before).required === true : false;
    if (required && !wasRequired) {
      out.push({
        code: 'parameter-newly-required',
        location: `${label} parameter ${key}`,
        message: `parameter ${key} is newly required`,
      });
    }
  }
  const bBody = resolve(ctx.base, base.requestBody ?? {});
  const cBody = resolve(ctx.cur, cur.requestBody ?? {});
  if (
    cur.requestBody &&
    cBody.required === true &&
    !(base.requestBody && bBody.required === true)
  ) {
    out.push({
      code: 'request-body-newly-required',
      location: `${label} request body`,
      message: 'request body is newly required',
    });
  }
  const bs = jsonSchemaOf(bBody.content);
  const cs = jsonSchemaOf(cBody.content);
  if (bs && cs) {
    compareSchema(ctx, bs, cs, 'request', `${label} request body#`, out, new Set());
  }
  const bResp = base.responses ?? {};
  const cResp = cur.responses ?? {};
  for (const status of Object.keys(bResp).sort()) {
    if (!(status in cResp)) {
      out.push({
        code: 'response-removed',
        location: `${label} response ${status}`,
        message: `response ${status} was removed`,
      });
      continue;
    }
    const br = resolve(ctx.base, bResp[status]);
    const cr = resolve(ctx.cur, cResp[status]);
    const bsch = jsonSchemaOf(br.content);
    const csch = jsonSchemaOf(cr.content);
    if (bsch && csch) {
      compareSchema(ctx, bsch, csch, 'response', `${label} response ${status}#`, out, new Set());
    }
  }
}

export function compareOpenApi(baseline, current) {
  const ctx = { base: baseline, cur: current };
  const out = [];
  const basePaths = baseline.paths ?? {};
  const curPaths = current.paths ?? {};
  for (const path of Object.keys(basePaths).sort()) {
    if (!(path in curPaths)) {
      out.push({ code: 'path-removed', location: path, message: `path ${path} was removed` });
      continue;
    }
    for (const method of METHODS) {
      const bo = basePaths[path][method];
      if (!bo) continue;
      const label = `${method.toUpperCase()} ${path}`;
      const co = curPaths[path][method];
      if (!co) {
        out.push({
          code: 'operation-removed',
          location: label,
          message: `operation ${label} was removed`,
        });
        continue;
      }
      compareOperation(ctx, label, bo, co, out);
    }
  }
  const seen = new Set();
  return out
    .filter((f) => {
      const k = `${f.code}\u0000${f.location}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) =>
      a.code === b.code
        ? a.location < b.location
          ? -1
          : a.location > b.location
            ? 1
            : 0
        : a.code < b.code
          ? -1
          : 1,
    );
}

export function validateAllowlist(allowlist) {
  if (!Array.isArray(allowlist)) throw new Error('allowlist must be a JSON array');
  allowlist.forEach((entry, i) => {
    const ok =
      entry &&
      typeof entry === 'object' &&
      typeof entry.code === 'string' &&
      typeof entry.location === 'string' &&
      typeof entry.reason === 'string' &&
      entry.reason.trim().length > 0;
    if (!ok) {
      throw new Error(`allowlist entry ${i} needs string code, location and a non-empty reason`);
    }
    if (!BREAKING_CODES.includes(entry.code)) {
      throw new Error(`allowlist entry ${i} has unknown code ${entry.code}`);
    }
  });
}

/** Returns { errors, allowed, report } where report is a deterministic text. */
export function checkCompat(baseline, current, allowlist = []) {
  validateAllowlist(allowlist);
  const findings = compareOpenApi(baseline, current);
  const used = new Set();
  const errors = [];
  const allowed = [];
  for (const f of findings) {
    const idx = allowlist.findIndex((a) => a.code === f.code && a.location === f.location);
    if (idx >= 0) {
      used.add(idx);
      allowed.push({ ...f, reason: allowlist[idx].reason });
    } else {
      errors.push(f);
    }
  }
  const stale = allowlist.filter((_, i) => !used.has(i));
  const lines = [];
  for (const f of errors) lines.push(`BREAKING ${f.code} ${f.location}: ${f.message}`);
  for (const f of allowed) lines.push(`ALLOWED ${f.code} ${f.location}: ${f.reason}`);
  for (const a of stale) lines.push(`STALE-ALLOWLIST ${a.code} ${a.location}: ${a.reason}`);
  lines.push(
    `openapi compat: ${errors.length} breaking, ${allowed.length} allowed, ${stale.length} stale allowlist entries`,
  );
  return { errors, allowed, stale, report: `${lines.join('\n')}\n` };
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function main(argv = process.argv.slice(2), root = repoRoot) {
  const opts = {
    baseline: join(root, 'docs/openapi.baseline.json'),
    current: join(root, 'docs/openapi.json'),
    allowlist: join(root, 'docs/openapi.compat-allowlist.json'),
  };
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i]?.replace(/^--/, '');
    if (!(name in opts) || argv[i + 1] === undefined) {
      process.stderr.write(
        `usage: check-openapi-compat [--baseline f] [--current f] [--allowlist f]\n`,
      );
      return 2;
    }
    opts[name] = argv[i + 1];
  }
  const result = checkCompat(
    readJson(opts.baseline),
    readJson(opts.current),
    readJson(opts.allowlist),
  );
  process.stdout.write(result.report);
  return result.errors.length > 0 || result.stale.length > 0 ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main();
}
