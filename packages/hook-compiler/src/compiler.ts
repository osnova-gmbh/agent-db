import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, parse } from 'node:path';
import {
  HookAdapterRegistry,
  validateHookAdapterEmitter,
  type HookAdapterEmitter,
} from './adapters.js';
import {
  canonicalJson,
  globToPythonRegex,
  sha256Hex,
  toolPatternToPythonRegex,
} from './canonical.js';
import {
  createDefaultCoreDmlSqlRules,
  HOOK_SPEC_SCHEMA_VERSION,
  LIFECYCLE_HOOKS,
  validateHookSpec,
  type HookSpec,
  type NormalizedHookSpec,
} from './schema.js';

export interface CompileHookGateOptions {
  /** Additional pluggable host adapters embedded into the compiled gate's ADAPTERS table. */
  readonly adapters?: readonly HookAdapterEmitter[];
  /** Optional pre-populated adapter registry whose adapters are embedded into the compiled gate. */
  readonly adapterRegistry?: HookAdapterRegistry;
}

export interface CompiledHookGate {
  readonly schemaVersion: typeof HOOK_SPEC_SCHEMA_VERSION;
  readonly specId: string;
  readonly hookSpecDigest: string;
  readonly policyPayloadJson: string;
  readonly policyPayloadSha256: string;
  readonly pythonSource: string;
  readonly scriptSha256: string;
  readonly registeredAdapters: readonly string[];
  readonly normalizedSpec: NormalizedHookSpec;
}

export interface WriteCompiledHookGateOptions {
  readonly outDir: string;
  readonly fileName?: string;
  readonly precompileBytecode?: boolean;
  readonly pythonExecutable?: string;
}

export interface WrittenHookGate {
  readonly scriptPath: string;
  readonly bytecodePath?: string;
  readonly hookSpecDigest: string;
  readonly scriptSha256: string;
  readonly bytecodeSha256?: string;
  readonly policyPayloadSha256: string;
}

interface CompiledPolicyPayload {
  readonly schema_version: 1;
  readonly spec_id: string;
  readonly hook_spec_digest: string;
  readonly default_tier: string;
  readonly fail_closed: boolean;
  readonly protect_git_hooks_and_config: boolean;
  readonly valid_lifecycle_hooks: readonly string[];
  readonly lifecycle_hooks: Record<
    string,
    {
      readonly enabled: boolean;
      readonly fail_closed: boolean;
      readonly timeout_ms: number;
      readonly match_tool_regexes: readonly string[];
      readonly match_operations: readonly string[];
    }
  >;
  readonly protected_paths: readonly {
    readonly rule_id: string;
    readonly category: string;
    readonly regex: string;
    readonly block_read: boolean;
    readonly is_wall: true;
    readonly rationale: string;
    readonly hint: string;
  }[];
  readonly blocked_folders: readonly {
    readonly rule_id: string;
    readonly regex: string;
    readonly block_read: boolean;
    readonly block_write: boolean;
    readonly is_wall: boolean;
    readonly rationale: string;
    readonly hint: string;
  }[];
  readonly blocked_tools: readonly {
    readonly rule_id: string;
    readonly regex: string;
    readonly is_wall: boolean;
    readonly tier: string;
    readonly lifecycle_hooks: readonly string[];
    readonly rationale: string;
    readonly hint: string;
  }[];
  readonly blocked_sql_patterns: readonly {
    readonly rule_id: string;
    readonly pattern: string;
    readonly case_insensitive: boolean;
    readonly is_wall: boolean;
    readonly rationale: string;
    readonly hint: string;
    readonly emit_signals: readonly {
      readonly code: string;
      readonly severity: string;
      readonly recoverability?: string;
      readonly details: Readonly<Record<string, string | number | boolean | null>>;
    }[];
  }[];
  readonly walls: readonly {
    readonly rule_id: string;
    readonly kind: string;
    readonly is_wall: true;
    readonly patterns: readonly string[];
    readonly compiled_regexes: readonly string[];
    readonly normalized_hosts: readonly string[];
    readonly operations: readonly string[];
    readonly lifecycle_hooks: readonly string[];
    readonly rationale: string;
    readonly hint: string;
    readonly emit_signals: readonly {
      readonly code: string;
      readonly severity: string;
      readonly recoverability?: string;
      readonly details: Readonly<Record<string, string | number | boolean | null>>;
    }[];
  }[];
  readonly hosts: {
    readonly trusted_hosts: readonly string[];
    readonly ai_model_hosts: readonly string[];
    readonly blocked_hosts: readonly string[];
    readonly unknown_host_tier: string;
    readonly unknown_host_hint: string;
    readonly blocked_host_hint: string;
  };
  readonly action_classes: readonly {
    readonly rule_id: string;
    readonly tier: string;
    readonly effect: string;
    readonly is_wall: boolean;
    readonly rationale: string;
    readonly hint: string;
    readonly lifecycle_hooks: readonly string[];
    readonly operations: readonly string[];
    readonly tool_regexes: readonly string[];
    readonly command_patterns: readonly string[];
    readonly path_regexes: readonly string[];
    readonly hosts: readonly string[];
    readonly emit_signals: readonly {
      readonly code: string;
      readonly severity: string;
      readonly recoverability?: string;
      readonly details: Readonly<Record<string, string | number | boolean | null>>;
    }[];
  }[];
  readonly semantic_contracts: readonly {
    readonly module_key: string;
    readonly model_key: string | null;
    readonly model_version: string | null;
    readonly contract_sha256: string | null;
    readonly constraint_id: string;
    readonly rule_id: string;
    readonly enforcement_export_key: string;
    readonly validation_query_export_key: string | null;
    readonly path_regexes: readonly string[];
    readonly sql_patterns: readonly string[];
    readonly command_patterns: readonly string[];
    readonly hint: string;
    readonly signal_code: string;
  }[];
}

function buildCompiledPayload(
  normalized: NormalizedHookSpec,
  hookSpecDigest: string,
): CompiledPolicyPayload {
  const lifecycleHooks: CompiledPolicyPayload['lifecycle_hooks'] = {};
  for (const binding of normalized.lifecycleHooks) {
    lifecycleHooks[binding.hook] = {
      enabled: binding.enabled,
      fail_closed: binding.failClosed,
      timeout_ms: binding.timeoutMs,
      match_tool_regexes: binding.matchTools.map(toolPatternToPythonRegex),
      match_operations: binding.matchOperations,
    };
  }

  return {
    schema_version: HOOK_SPEC_SCHEMA_VERSION,
    spec_id: normalized.specId,
    hook_spec_digest: hookSpecDigest,
    default_tier: normalized.defaultTier,
    fail_closed: normalized.failClosed,
    protect_git_hooks_and_config: normalized.protectGitHooksAndConfig,
    valid_lifecycle_hooks: LIFECYCLE_HOOKS,
    lifecycle_hooks: lifecycleHooks,
    protected_paths: normalized.protectedPaths.map((rule) => ({
      rule_id: rule.ruleId,
      category: rule.category,
      regex: globToPythonRegex(rule.glob),
      block_read: rule.blockRead,
      is_wall: true,
      rationale: rule.rationale,
      hint: rule.hint,
    })),
    blocked_folders: normalized.blockedFolders.map((rule) => ({
      rule_id: rule.ruleId,
      regex: globToPythonRegex(rule.glob),
      block_read: rule.blockRead,
      block_write: rule.blockWrite,
      is_wall: rule.isWall,
      rationale: rule.rationale,
      hint: rule.hint,
    })),
    blocked_tools: normalized.blockedTools.map((rule) => ({
      rule_id: rule.ruleId,
      regex: toolPatternToPythonRegex(rule.toolPattern),
      is_wall: rule.isWall,
      tier: rule.tier,
      lifecycle_hooks: rule.lifecycleHooks,
      rationale: rule.rationale,
      hint: rule.hint,
    })),
    blocked_sql_patterns: normalized.blockedSqlPatterns.map((rule) => ({
      rule_id: rule.ruleId,
      pattern: rule.pattern,
      case_insensitive: rule.caseInsensitive,
      is_wall: rule.isWall,
      rationale: rule.rationale,
      hint: rule.hint,
      emit_signals: rule.emitSignals,
    })),
    walls: normalized.walls.map((rule) => {
      const isGlobKind = rule.kind === 'path' || rule.kind === 'measurement';
      const isToolKind = rule.kind === 'tool';
      const isHostKind = rule.kind === 'host';
      return {
        rule_id: rule.ruleId,
        kind: rule.kind,
        is_wall: true,
        patterns: rule.patterns,
        compiled_regexes: isGlobKind
          ? rule.patterns.map(globToPythonRegex)
          : isToolKind
            ? rule.patterns.map(toolPatternToPythonRegex)
            : isHostKind
              ? []
              : rule.patterns,
        normalized_hosts: isHostKind ? rule.patterns.map((h) => h.trim().toLowerCase()) : [],
        operations: rule.operations,
        lifecycle_hooks: rule.lifecycleHooks,
        rationale: rule.rationale,
        hint: rule.hint,
        emit_signals: rule.emitSignals,
      };
    }),
    hosts: {
      trusted_hosts: normalized.hosts.trustedHosts,
      ai_model_hosts: normalized.hosts.aiModelHosts,
      blocked_hosts: normalized.hosts.blockedHosts,
      unknown_host_tier: normalized.hosts.unknownHostTier,
      unknown_host_hint: normalized.hosts.unknownHostHint,
      blocked_host_hint: normalized.hosts.blockedHostHint,
    },
    action_classes: normalized.actionClasses.map((rule) => ({
      rule_id: rule.ruleId,
      tier: rule.tier,
      effect: rule.effect,
      is_wall: rule.isWall,
      rationale: rule.rationale,
      hint: rule.hint,
      lifecycle_hooks: rule.lifecycleHooks,
      operations: rule.operations,
      tool_regexes: rule.tools.map(toolPatternToPythonRegex),
      command_patterns: rule.commandPatterns,
      path_regexes: rule.pathGlobs.map(globToPythonRegex),
      hosts: rule.hosts,
      emit_signals: rule.emitSignals,
    })),
    semantic_contracts: normalized.semanticContracts.map((rule) => ({
      module_key: rule.moduleKey,
      model_key: rule.modelKey ?? null,
      model_version: rule.modelVersion ?? null,
      contract_sha256: rule.contractSha256 ?? null,
      constraint_id: rule.constraintId,
      rule_id: rule.ruleId,
      enforcement_export_key: rule.enforcementExportKey,
      validation_query_export_key: rule.validationQueryExportKey ?? null,
      path_regexes: rule.matchPathGlobs.map(globToPythonRegex),
      sql_patterns: rule.matchSqlPatterns,
      command_patterns: rule.matchCommandPatterns,
      hint: rule.hint,
      signal_code: rule.signalCode,
    })),
  };
}

function collectAdapters(options: CompileHookGateOptions): readonly HookAdapterEmitter[] {
  const byId = new Map<string, HookAdapterEmitter>();
  const byFlag = new Map<string, HookAdapterEmitter>();
  const all: HookAdapterEmitter[] = [
    ...(options.adapterRegistry?.list() ?? []),
    ...(options.adapters ?? []),
  ];
  for (const adapter of all) {
    validateHookAdapterEmitter(adapter);
    if (byId.has(adapter.id)) {
      throw new Error(`duplicate hook adapter id "${adapter.id}"`);
    }
    if (byFlag.has(adapter.cliFlag)) {
      throw new Error(`duplicate hook adapter flag "${adapter.cliFlag}"`);
    }
    byId.set(adapter.id, adapter);
    byFlag.set(adapter.cliFlag, adapter);
  }
  return [...byId.values()].sort((a, b) => a.cliFlag.localeCompare(b.cliFlag));
}

function renderPythonStringLiteral(text: string): string {
  // JSON.stringify produces valid double-quoted string escaping compatible with Python string literals
  // once lone Unicode line separators (if any) are escaped.
  return JSON.stringify(text).replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
}

function renderPythonGateSource(
  hookSpecDigest: string,
  policyPayloadJson: string,
  policyPayloadSha256: string,
  adapters: readonly HookAdapterEmitter[],
): string {
  const adapterCodeSections: string[] = [];
  const adapterRegistrations: string[] = [];

  for (const adapter of adapters) {
    if (adapter.pythonAdapterCode && adapter.pythonDecodeFn && adapter.pythonEncodeFn) {
      adapterCodeSections.push(
        `# --- Adapter: ${adapter.id} (${adapter.cliFlag}) ---\n${adapter.pythonAdapterCode.trim()}`,
      );
      adapterRegistrations.push(
        `register_adapter(${JSON.stringify(adapter.cliFlag)}, ${adapter.pythonDecodeFn}, ${adapter.pythonEncodeFn})`,
      );
    }
  }

  const embeddedAdaptersBlock =
    adapterCodeSections.length > 0
      ? `\n${adapterCodeSections.join('\n\n')}\n\n${adapterRegistrations.join('\n')}\n`
      : '\n# Additional host adapters may be registered via register_adapter(flag, decode_fn, encode_fn).\n';

  return `#!/usr/bin/env python3
"""Self-contained, stdlib-only AgentDB hook gate (runnable via python -I -S).

Embedded SHA-256 self-verification protects the compiled policy payload and
hook_spec_digest. All integrity, malformed-input, and wall failures fail closed.
"""
import sys

try:
    import _json as _cjson
except Exception:
    _cjson = None

try:
    from _sha2 import sha256 as _sha256
except Exception:
    try:
        from _sha256 import sha256 as _sha256
    except Exception:
        try:
            from _hashlib import openssl_sha256 as _sha256
        except Exception:
            import hashlib as _hashlib_mod

            _sha256 = _hashlib_mod.sha256

SCHEMA_VERSION = 1
HOOK_SPEC_DIGEST = ${renderPythonStringLiteral(hookSpecDigest)}
POLICY_PAYLOAD_SHA256 = ${renderPythonStringLiteral(policyPayloadSha256)}
POLICY_PAYLOAD_JSON = ${renderPythonStringLiteral(policyPayloadJson)}

_IS_WIN = sys.platform == "win32"
_RE_IGNORECASE = 2
_RE_DOTALL = 16
_PATH_FLAGS = _RE_IGNORECASE if _IS_WIN else 0
_HEX_CHARS = frozenset("0123456789abcdef")
_WS_CHARS = frozenset(" \\t\\r\\n")
_DIGITS = frozenset("0123456789")
_WORD_CHARS = frozenset("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_")
_RE_MOD = None
_RX_CACHE = {}
_GLOB_CACHE = {}
# The generic literal scan ignores nested groups. Every branch of the
# built-in SQL wall requires "core", even with quotes and mixed case.
# Key by exact pattern, since a custom rule can reuse the same rule ID.
_REQ_LIT_CACHE = {
    ${renderPythonStringLiteral(createDefaultCoreDmlSqlRules()[0]!.pattern)}: ("core",),
}
_SIMPLE_PAT_CACHE = {}


def _get_re():
    global _RE_MOD
    if _RE_MOD is None:
        import re as _re_mod

        _RE_MOD = _re_mod
    return _RE_MOD


class _FastJson:
    """Minimal strict RFC 8259 JSON codec backed by built-in _json (avoids slow json/re startup)."""

    @staticmethod
    def _skip_ws(s, i, n):
        while i < n and s[i] in _WS_CHARS:
            i += 1
        return i

    @classmethod
    def _parse_number(cls, s, i, n):
        start = i
        if i < n and s[i] == "-":
            i += 1
        if i >= n or s[i] not in _DIGITS:
            raise ValueError("invalid JSON number")
        if s[i] == "0":
            i += 1
            if i < n and s[i] in _DIGITS:
                raise ValueError("leading zero in JSON number")
        else:
            while i < n and s[i] in _DIGITS:
                i += 1
        is_float = False
        if i < n and s[i] == ".":
            is_float = True
            i += 1
            if i >= n or s[i] not in _DIGITS:
                raise ValueError("invalid fractional JSON number")
            while i < n and s[i] in _DIGITS:
                i += 1
        if i < n and s[i] in ("e", "E"):
            is_float = True
            i += 1
            if i < n and s[i] in ("+", "-"):
                i += 1
            if i >= n or s[i] not in _DIGITS:
                raise ValueError("invalid exponent in JSON number")
            while i < n and s[i] in _DIGITS:
                i += 1
        token = s[start:i]
        return (float(token) if is_float else int(token)), i

    @classmethod
    def _parse_value(cls, s, i, n, parse_constant, depth):
        if depth > 128:
            raise ValueError("JSON nesting depth exceeded")
        i = cls._skip_ws(s, i, n)
        if i >= n:
            raise ValueError("unexpected end of JSON input")
        ch = s[i]
        if ch == '"':
            return _cjson.scanstring(s, i + 1, True)
        if ch == "{":
            i = cls._skip_ws(s, i + 1, n)
            obj = {}
            if i < n and s[i] == "}":
                return obj, i + 1
            while True:
                if i >= n or s[i] != '"':
                    raise ValueError("expected JSON object key string")
                key, i = _cjson.scanstring(s, i + 1, True)
                i = cls._skip_ws(s, i, n)
                if i >= n or s[i] != ":":
                    raise ValueError("expected ':' after JSON object key")
                val, i = cls._parse_value(s, i + 1, n, parse_constant, depth + 1)
                obj[key] = val
                i = cls._skip_ws(s, i, n)
                if i < n and s[i] == ",":
                    i = cls._skip_ws(s, i + 1, n)
                    continue
                if i < n and s[i] == "}":
                    return obj, i + 1
                raise ValueError("expected ',' or '}' in JSON object")
        if ch == "[":
            i = cls._skip_ws(s, i + 1, n)
            arr = []
            if i < n and s[i] == "]":
                return arr, i + 1
            while True:
                val, i = cls._parse_value(s, i, n, parse_constant, depth + 1)
                arr.append(val)
                i = cls._skip_ws(s, i, n)
                if i < n and s[i] == ",":
                    i = cls._skip_ws(s, i + 1, n)
                    continue
                if i < n and s[i] == "]":
                    return arr, i + 1
                raise ValueError("expected ',' or ']' in JSON array")
        if ch == "t" and s.startswith("true", i):
            return True, i + 4
        if ch == "f" and s.startswith("false", i):
            return False, i + 5
        if ch == "n" and s.startswith("null", i):
            return None, i + 4
        if ch == "N" and s.startswith("NaN", i):
            if parse_constant is not None:
                return parse_constant("NaN"), i + 3
            raise ValueError("non-standard JSON constant: NaN")
        if ch == "I" and s.startswith("Infinity", i):
            if parse_constant is not None:
                return parse_constant("Infinity"), i + 8
            raise ValueError("non-standard JSON constant: Infinity")
        if ch == "-" and s.startswith("-Infinity", i):
            if parse_constant is not None:
                return parse_constant("-Infinity"), i + 9
            raise ValueError("non-standard JSON constant: -Infinity")
        if ch == "-" or ch in _DIGITS:
            return cls._parse_number(s, i, n)
        raise ValueError("unexpected JSON token")

    @classmethod
    def loads(cls, text, parse_constant=None):
        if _cjson is None:
            import json as _stdlib_json

            return _stdlib_json.loads(text, parse_constant=parse_constant)
        if not isinstance(text, str):
            raise ValueError("JSON input must be a string")
        n = len(text)
        val, idx = cls._parse_value(text, 0, n, parse_constant, 0)
        idx = cls._skip_ws(text, idx, n)
        if idx != n:
            raise ValueError("trailing data after JSON value")
        return val

    @classmethod
    def _dump_into(cls, obj, out, item_sep, key_sep, sort_keys):
        if obj is None:
            out.append("null")
        elif obj is True:
            out.append("true")
        elif obj is False:
            out.append("false")
        elif isinstance(obj, str):
            out.append(_cjson.encode_basestring_ascii(obj))
        elif isinstance(obj, int):
            out.append(str(obj))
        elif isinstance(obj, float):
            if obj != obj or obj == float("inf") or obj == float("-inf"):
                raise ValueError("Out of range float values are not JSON compliant")
            out.append(repr(obj))
        elif isinstance(obj, (list, tuple)):
            out.append("[")
            for idx, item in enumerate(obj):
                if idx:
                    out.append(item_sep)
                cls._dump_into(item, out, item_sep, key_sep, sort_keys)
            out.append("]")
        elif isinstance(obj, dict):
            out.append("{")
            items = sorted(obj.items(), key=lambda kv: kv[0]) if sort_keys else obj.items()
            first = True
            for k, v in items:
                if not isinstance(k, str):
                    raise TypeError("JSON object keys must be strings")
                if not first:
                    out.append(item_sep)
                first = False
                out.append(_cjson.encode_basestring_ascii(k))
                out.append(key_sep)
                cls._dump_into(v, out, item_sep, key_sep, sort_keys)
            out.append("}")
        else:
            raise TypeError(f"Object of type {type(obj).__name__} is not JSON serializable")

    @classmethod
    def dumps(cls, obj, separators=(",", ":"), sort_keys=False):
        if _cjson is None:
            import json as _stdlib_json

            return _stdlib_json.dumps(obj, separators=separators, sort_keys=sort_keys)
        item_sep, key_sep = separators
        out = []
        cls._dump_into(obj, out, item_sep, key_sep, sort_keys)
        return "".join(out)


json = _FastJson

try:
    import nt as _sys_os
except Exception:
    try:
        import posix as _sys_os
    except Exception:
        import os as _sys_os


def _getenv(name):
    env = _sys_os.environ
    if _IS_WIN:
        val = env.get(name)
        return val if isinstance(val, str) else ""
    val = env.get(name.encode("utf-8"))
    if isinstance(val, bytes):
        return val.decode("utf-8", "surrogateescape")
    val_str = env.get(name)
    return val_str if isinstance(val_str, str) else ""


def _is_sha256(value):
    return isinstance(value, str) and len(value) == 64 and not (set(value) - _HEX_CHARS)


def _rx(pattern, flags=0):
    key = (pattern, flags)
    compiled = _RX_CACHE.get(key)
    if compiled is None:
        _re = _get_re()
        real_flags = 0
        if flags & _RE_IGNORECASE:
            real_flags |= _re.IGNORECASE
        if flags & _RE_DOTALL:
            real_flags |= _re.DOTALL
        compiled = _re.compile(pattern, real_flags)
        _RX_CACHE[key] = compiled
    return compiled


def _parse_glob_regex(regex_str):
    cached = _GLOB_CACHE.get(regex_str, False)
    if cached is not False:
        return cached
    if not (regex_str.startswith("^") and regex_str.endswith("$")):
        _GLOB_CACHE[regex_str] = None
        return None
    body = regex_str[1:-1]
    tokens = []
    lit = []
    i = 0
    n = len(body)

    def flush():
        if lit:
            tokens.append(("lit", "".join(lit)))
            lit.clear()

    while i < n:
        if body.startswith("(?:.*/)?", i):
            flush()
            tokens.append(("any_seg", ""))
            i += 8
        elif body.startswith("(?:/.*)?", i):
            flush()
            tokens.append(("opt_sub", ""))
            i += 8
        elif body.startswith("[^/]*", i):
            flush()
            tokens.append(("star_ns", ""))
            i += 5
        elif body.startswith("[^/]", i):
            flush()
            tokens.append(("q_ns", ""))
            i += 4
        elif body.startswith(".*", i):
            flush()
            tokens.append(("any", ""))
            i += 2
        else:
            ch = body[i]
            if ch == "\\\\":
                if i + 1 >= n:
                    _GLOB_CACHE[regex_str] = None
                    return None
                nxt = body[i + 1]
                if nxt in "^$.*+?()[]{}|\\\\":
                    lit.append(nxt)
                    i += 2
                    continue
                _GLOB_CACHE[regex_str] = None
                return None
            if ch == ".":
                flush()
                tokens.append(("dot", ""))
                i += 1
            elif ch in "^$*+?()[]{}|":
                _GLOB_CACHE[regex_str] = None
                return None
            else:
                lit.append(ch)
                i += 1
    flush()
    res = tuple(tokens)
    _GLOB_CACHE[regex_str] = res
    return res


def _glob_regex_match(regex_str, text, ignore_case=False):
    tokens = _parse_glob_regex(regex_str)
    if tokens is None:
        return bool(_rx(regex_str, _RE_IGNORECASE if ignore_case else 0).match(text))
    s = text.lower() if ignore_case else text
    m = len(tokens)
    n = len(s)
    memo = {}

    def dp(ti, si):
        key = (ti, si)
        res = memo.get(key)
        if res is not None:
            return res
        if ti == m:
            ans = si == n
            memo[key] = ans
            return ans
        kind, val = tokens[ti]
        ans = False
        if kind == "lit":
            v = val.lower() if ignore_case else val
            if s.startswith(v, si):
                ans = dp(ti + 1, si + len(v))
        elif kind == "dot":
            if si < n and s[si] != "\\n":
                ans = dp(ti + 1, si + 1)
        elif kind == "q_ns":
            if si < n and s[si] != "/":
                ans = dp(ti + 1, si + 1)
        elif kind == "star_ns":
            pos = si
            while True:
                if dp(ti + 1, pos):
                    ans = True
                    break
                if pos >= n or s[pos] == "/":
                    break
                pos += 1
        elif kind == "any":
            pos = si
            while True:
                if dp(ti + 1, pos):
                    ans = True
                    break
                if pos >= n or s[pos] == "\\n":
                    break
                pos += 1
        elif kind == "any_seg":
            if dp(ti + 1, si):
                ans = True
            else:
                pos = si
                while pos < n and s[pos] != "\\n":
                    if s[pos] == "/" and dp(ti + 1, pos + 1):
                        ans = True
                        break
                    pos += 1
        elif kind == "opt_sub":
            if dp(ti + 1, si):
                ans = True
            elif si < n and s[si] == "/":
                pos = si + 1
                while True:
                    if dp(ti + 1, pos):
                        ans = True
                        break
                    if pos >= n or s[pos] == "\\n":
                        break
                    pos += 1
        memo[key] = ans
        return ans

    return dp(0, 0)


def _required_literals(pattern):
    cached = _REQ_LIT_CACHE.get(pattern)
    if cached is not None:
        return cached
    lits = []
    cur = []
    depth = 0
    in_class = False
    i = 0
    n = len(pattern)
    while i < n:
        ch = pattern[i]
        if ch == "\\\\" and i + 1 < n:
            nxt = pattern[i + 1]
            if not in_class and depth == 0 and nxt in ".-/:_@":
                cur.append(nxt)
            else:
                if cur:
                    lits.append("".join(cur))
                    cur.clear()
            i += 2
            continue
        if in_class:
            if ch == "]":
                in_class = False
            i += 1
            continue
        if ch == "[":
            if cur:
                lits.append("".join(cur))
                cur.clear()
            in_class = True
            i += 1
            continue
        if ch == "(":
            if cur:
                lits.append("".join(cur))
                cur.clear()
            depth += 1
            i += 1
            continue
        if ch == ")":
            depth = max(0, depth - 1)
            i += 1
            continue
        if depth == 0:
            if ch == "|":
                _REQ_LIT_CACHE[pattern] = ()
                return ()
            if ch in "?*{":
                if cur:
                    cur.pop()
                    if cur:
                        lits.append("".join(cur))
                        cur.clear()
                if ch == "{":
                    end = pattern.find("}", i)
                    i = (end + 1) if end >= 0 else (i + 1)
                else:
                    i += 1
                continue
            if ch in "^$.+":
                if cur:
                    lits.append("".join(cur))
                    cur.clear()
                i += 1
                continue
            cur.append(ch)
        i += 1
    if cur:
        lits.append("".join(cur))
    res = tuple(s.lower() for s in lits if len(s) >= 2)
    _REQ_LIT_CACHE[pattern] = res
    return res


def _parse_simple_pattern(pattern):
    cached = _SIMPLE_PAT_CACHE.get(pattern, False)
    if cached is not False:
        return cached
    i = 0
    n = len(pattern)
    anchored_start = False
    anchored_end = False
    if pattern.startswith("^"):
        anchored_start = True
        i += 1
    if pattern.endswith("$") and not pattern.endswith("\\\\$"):
        anchored_end = True
        n -= 1
    ops = []
    lit = []

    def flush():
        if lit:
            ops.append(("lit", "".join(lit)))
            lit.clear()

    while i < n:
        ch = pattern[i]
        if ch == "\\\\":
            if i + 1 >= n:
                _SIMPLE_PAT_CACHE[pattern] = None
                return None
            nxt = pattern[i + 1]
            if nxt == "b":
                flush()
                ops.append(("wb", ""))
                i += 2
            elif nxt == "s" and i + 2 < n and pattern[i + 2] == "+":
                flush()
                ops.append(("ws+", ""))
                i += 3
            elif nxt in ".-/:_@":
                lit.append(nxt)
                i += 2
            else:
                _SIMPLE_PAT_CACHE[pattern] = None
                return None
        elif ch in "^$.*+?()[]{}|":
            _SIMPLE_PAT_CACHE[pattern] = None
            return None
        else:
            lit.append(ch)
            i += 1
    flush()
    res = (anchored_start, anchored_end, tuple(ops))
    _SIMPLE_PAT_CACHE[pattern] = res
    return res


def _regex_search_fast(pattern, text, ignore_case=True):
    if not text:
        return False
    req = _required_literals(pattern)
    if req:
        hay = text.lower()
        for tok in req:
            if tok not in hay:
                return False
    simple = _parse_simple_pattern(pattern)
    if simple is not None:
        anchored_start, anchored_end, ops = simple
        s = text.lower() if ignore_case else text
        n = len(s)

        def is_wb(pos):
            left = pos > 0 and s[pos - 1] in _WORD_CHARS
            right = pos < n and s[pos] in _WORD_CHARS
            return left != right

        def match_from(oi, si):
            if oi == len(ops):
                return (si == n) if anchored_end else True
            kind, val = ops[oi]
            if kind == "lit":
                v = val.lower() if ignore_case else val
                if s.startswith(v, si):
                    return match_from(oi + 1, si + len(v))
                return False
            if kind == "wb":
                return is_wb(si) and match_from(oi + 1, si)
            if kind == "ws+":
                if si >= n or s[si] not in _WS_CHARS:
                    return False
                j = si + 1
                while j < n and s[j] in _WS_CHARS:
                    j += 1
                for k in range(j, si, -1):
                    if match_from(oi + 1, k):
                        return True
                return False
            return False

        if anchored_start:
            return match_from(0, 0)
        for start_pos in range(n + 1):
            if match_from(0, start_pos):
                return True
        return False
    return bool(_rx(pattern, _RE_IGNORECASE if ignore_case else 0).search(text))


_GIT_PROGRAM_PAT = r"(?:^|/)\\.git(?:/worktrees/[^/]+)?/(?:hooks(?:/|$)|config$|config\\.worktree$)"
_PCT_PAT = r"%([0-9a-fA-F]{2})"
_URL_HOST_PAT = (
    r"(?i)\\b(?:https?|wss?|ftps?|sftp|ssh|git|rsync|socks4a?|socks5h?)://(?:[^/@\\s]+@)?(\\[[0-9a-f:.]+\\]|[a-z0-9._-]+)(?::\\d+)?"
)
_SSH_HOST_PAT = r"(?i)\\b(?:ssh|scp|sftp|rsync)\\b[^;|&]*?\\b[a-z0-9._-]+@(\\[[0-9a-f:.]+\\]|[a-z0-9._-]+)"
_DEV_NET_PAT = r"""(?i)/dev/(?:tcp|udp)/(\\[[0-9a-f:.]+\\]|[^/\\s;|&'"<>]+)(?:/[^\\s;|&'"<>]*)?"""
_SOCAT_ADDR_PAT = r"(?i)^(?:(?:tcp|udp|sctp)[46]?(?:-[a-z]+)?|openssl(?:-[a-z]+)?|socks4a?|proxy):(\\[[0-9a-f:.]+\\]|[^:,]+)"
_PY_NET_PRIMITIVE_PAT = (
    r"(?i)\\b(?:socket|urllib|urllib2|urllib3|requests|http\\.client|httpx|aiohttp|"
    r"ftplib|smtplib|telnetlib|xmlrpc|websockets?|curl_cffi|pycurl)\\b"
)
_PY_NET_MODULES = frozenset({
    "socket", "urllib", "urllib.request", "http.client", "ftplib", "smtplib", "telnetlib",
})
_JS_NET_PRIMITIVE_PAT = (
    r"""(?:\\bfetch\\s*\\(|\\bnet\\.(?:connect|createConnection)\\b|\\btls\\.connect\\b|\\bdgram\\b|"""
    r"""\\bhttps?\\.(?:get|request)\\b|\\bhttp2\\.connect\\b|\\bnew\\s+WebSocket\\b|"""
    r"""\\b(?:require|import)\\s*\\(\\s*['"](?:node:)?(?:http|https|http2|net|tls|dgram|dns)['"]\\s*\\))"""
)
_PERL_NET_PRIMITIVE_PAT = (
    r"(?i)(?:\\b(?:IO::Socket|LWP::|HTTP::Tiny|Net::HTTP|Net::FTP|Net::SMTP|"
    r"Mojo::UserAgent|WWW::Mechanize)\\b|\\buse\\s+Socket\\b|\\bsocket\\s*\\()"
)
_RUBY_NET_PRIMITIVE_PAT = (
    r"""(?i)(?:\\b(?:TCPSocket|UDPSocket|Net::HTTP|OpenURI|HTTParty|Faraday|RestClient)\\b|"""
    r"""\\brequire\\s*\\(?\\s*['"](?:socket|net/http|net/https|open-uri|resolv)['"]\\s*\\)?)"""
)
_PHP_NET_PRIMITIVE_PAT = (
    r"(?i)\\b(?:fsockopen|pfsockopen|curl_init|curl_exec|file_get_contents|"
    r"stream_socket_client|socket_create|socket_connect|gethostbyname|dns_get_record)\\b"
)
_LUA_NET_PRIMITIVE_PAT = (
    r"""(?i)(?:\\b(?:socket\\.tcp|socket\\.udp|socket\\.connect|socket\\.http|luasocket)\\b|"""
    r"""\\brequire\\s*\\(?\\s*['"](?:socket(?:\\.[a-z]+)?|http\\.[a-z]+|ssl\\.https)['"]\\s*\\)?)"""
)
_PS_NET_PRIMITIVE_PAT = (
    r"(?i)(?:\\b(?:iwr|irm|invoke-webrequest|invoke-restmethod|start-bitstransfer|"
    r"test-netconnection|resolve-dnsname)\\b|\\b(?:Net\\.WebClient|Net\\.Http\\.HttpClient|"
    r"Net\\.Sockets\\.TcpClient|Net\\.Sockets\\.UdpClient)\\b)"
)
_NET_SCAN_HINTS = (
    "curl", "wget", "ssh", "scp", "sftp", "rsync",
    "nc", "ncat", "netcat", "socat", "telnet", "ftp",
    "openssl", "dig", "nslookup", "host", "git",
    "ping", "traceroute", "tracepath", "whois", "nmap", "ssh-keyscan", "mtr", "arping",
    "http", "perl", "ruby", "php", "lua", "docker", "podman",
    "powershell", "pwsh", "iwr", "irm", "invoke-webrequest", "invoke-restmethod",
    "/dev/tcp", "/dev/udp", "python", "py", "node", "deno", "bun",
    "http_proxy", "https_proxy", "all_proxy", "ftp_proxy", "git_ssh", "git_proxy",
)
_SHELL_LEAD_KEYWORDS = frozenset({
    "{", "}", "(", ")", "!", "if", "then", "elif", "else", "fi",
    "do", "done", "while", "until", "coproc", "esac", "in",
})
_CMD_WRAPPERS = frozenset({
    "sudo", "doas", "env", "command", "nohup", "setsid", "time", "timeout",
    "nice", "ionice", "stdbuf", "exec",
    "watch", "strace", "ltrace", "chrt", "taskset", "unshare", "flock",
    "xargs", "parallel", "busybox",
    "su", "script", "tmux", "chroot", "gdb", "valgrind",
})
_WRAPPER_VAL_FLAGS = {
    "sudo": frozenset({
        "-u", "--user", "-g", "--group", "-h", "--host", "-p", "--prompt",
        "-r", "--role", "-t", "--type", "-U", "--other-user", "-C", "--close-from",
        "-D", "--chdir", "-R", "--chroot", "-T", "--command-timeout",
    }),
    "doas": frozenset({"-u", "-C"}),
    "env": frozenset({
        "-u", "--unset", "-C", "--chdir", "-S", "--split-string",
        "--block-signal", "--default-signal", "--ignore-signal",
    }),
    "timeout": frozenset({"-k", "--kill-after", "-s", "--signal"}),
    "nice": frozenset({"-n", "--adjustment"}),
    "ionice": frozenset({"-c", "--class", "-n", "--classdata", "-p", "-P", "-u"}),
    "stdbuf": frozenset({"-i", "--input", "-o", "--output", "-e", "--error"}),
    "time": frozenset({"-o", "--output", "-f", "--format"}),
    "exec": frozenset({"-a"}),
    "watch": frozenset({"-n", "--interval"}),
    "strace": frozenset({
        "-e", "-o", "-p", "-s", "-S", "-u", "-P", "-E", "-I", "-O", "-a", "-b",
        "--trace", "--output", "--attach", "--string-limit", "--sort-by", "--user",
        "--trace-path", "--env", "--interruptible", "--syscall-times",
    }),
    "ltrace": frozenset({
        "-e", "-o", "-p", "-s", "-u", "-F", "-l", "-x", "-a", "-n", "-w",
        "--config", "--library", "--output",
    }),
    "chrt": frozenset({"-p", "--pid"}),
    "taskset": frozenset({"-c", "--cpu-list", "-p", "--pid"}),
    "unshare": frozenset({
        "-S", "--setuid", "-G", "--setgid", "-R", "--root", "-w", "--wd",
        "--propagation", "--map-user", "--map-group",
    }),
    "flock": frozenset({"-w", "--wait", "--timeout", "-E", "--conflict-exit-code"}),
    "xargs": frozenset({
        "-I", "-J", "-L", "-n", "-P", "-s", "-d", "-a", "-E",
        "--replace", "--max-lines", "--max-args", "--max-procs", "--max-chars",
        "--delimiter", "--arg-file", "--eof", "--process-slot-var",
    }),
    "parallel": frozenset({
        "-j", "--jobs", "-n", "--max-args", "-N", "-I", "-d", "--delimiter",
        "-a", "--arg-file", "-S", "--sshlogin", "--sshloginfile", "--wd",
        "--workdir", "--colsep", "--tagstring", "--results", "--joblog",
        "--timeout", "--retries", "--delay",
    }),
    "su": frozenset({"-s", "--shell", "-g", "--group", "-G", "--supp-group", "-w", "--whitelist-environment"}),
    "script": frozenset({"-t", "--timing", "-T", "--log-timing", "-I", "--log-in", "-O", "--log-out", "-B", "--log-io"}),
    "tmux": frozenset({"-L", "-S", "-f", "-c"}),
    "chroot": frozenset({"--userspec", "--groups"}),
    "gdb": frozenset({
        "-ex", "-iex", "-x", "-ix", "-cd", "-d", "-s", "-se", "-c", "-p", "-tty", "-b",
        "--eval-command", "--init-eval-command", "--command", "--init-command",
        "--directory", "--symbols", "--exec", "--core", "--pid",
    }),
    "valgrind": frozenset(),
    "busybox": frozenset(),
    "nohup": frozenset(),
    "setsid": frozenset(),
    "command": frozenset(),
}
_WRAPPER_VAL_LETTERS = {
    "sudo": frozenset("ughprtUCDRT"),
    "doas": frozenset("uC"),
    "env": frozenset("uCS"),
    "timeout": frozenset("ks"),
    "nice": frozenset("n"),
    "ionice": frozenset("cnpPu"),
    "stdbuf": frozenset("ioe"),
    "time": frozenset("of"),
    "exec": frozenset("a"),
    "watch": frozenset("n"),
    "strace": frozenset("eopsSuPEIOab"),
    "ltrace": frozenset("eopsuFlxanw"),
    "chrt": frozenset("p"),
    "taskset": frozenset("cp"),
    "unshare": frozenset("SGRw"),
    "flock": frozenset("wE"),
    "xargs": frozenset("IJLnPsdaE"),
    "parallel": frozenset("jnNIdaS"),
    "su": frozenset("sgGw"),
    "script": frozenset("tTIOB"),
    "tmux": frozenset("LSfc"),
}
_SHELL_INTERP_BINS = frozenset({"sh", "bash", "zsh", "dash", "ksh", "ash"})
_PROXY_ENV_KEYS = frozenset({"http_proxy", "https_proxy", "all_proxy", "ftp_proxy"})
_GIT_SSH_ENV_KEYS = frozenset({"git_ssh_command", "git_ssh", "git_proxy_command"})
_CURL_PROXY_FLAGS = frozenset({
    "-x", "--proxy", "--preproxy", "--socks4", "--socks4a", "--socks5",
    "--socks5-hostname", "--doh-url",
})
_CURL_VAL_FLAGS = frozenset({
    "-H", "--header", "-X", "--request", "-u", "--user", "-A", "--user-agent",
    "-e", "--referer", "-o", "--output", "--output-dir", "-d", "--data", "--data-raw",
    "--data-binary", "--data-urlencode", "--data-ascii", "--json", "-F", "--form",
    "--form-string", "-b", "--cookie", "-c", "--cookie-jar", "-m", "--max-time",
    "--connect-timeout", "-w", "--write-out", "-T", "--upload-file",
    "--cert", "--key", "--cacert", "-E", "-U", "--proxy-user",
    "--interface", "--limit-rate", "--retry", "--retry-delay",
    "--retry-max-time", "--max-redirs", "--max-filesize", "--range", "-r",
    "-D", "--dump-header", "--stderr", "--trace", "--trace-ascii",
})
_CURL_VAL_LETTERS = frozenset("HXuAeodFbcwmTEUrD")
_WGET_VAL_FLAGS = frozenset({
    "-O", "--output-document", "-o", "--output-file", "-a", "--append-output",
    "-P", "--directory-prefix", "-U", "--user-agent", "--header",
    "--post-data", "--post-file", "--body-data", "--body-file", "--method",
    "-T", "--timeout", "--dns-timeout", "--connect-timeout", "--read-timeout",
    "-t", "--tries", "-w", "--wait", "--limit-rate", "-Q", "--quota",
    "--user", "--password", "--http-user", "--http-password",
    "--proxy-user", "--proxy-password", "--load-cookies", "--save-cookies",
    "--ca-certificate", "--ca-directory", "--certificate", "--private-key",
})
_SSH_VAL_FLAGS = frozenset({
    "-p", "-P", "-i", "-o", "-l", "-F", "-J", "-L", "-R", "-D", "-W", "-b",
    "-c", "-e", "-m", "-S", "-w", "-B", "-E", "-I", "-O", "-Q", "--rsh",
})
_SSH_VAL_LETTERS = frozenset("pPioFlJLRDWbcmSwBEIQ")
_RSYNC_VAL_FLAGS = frozenset({
    "-e", "--rsh", "--rsync-path", "--exclude", "--exclude-from", "--include",
    "--include-from", "--files-from", "--filter", "-f", "--port", "--bwlimit",
    "--timeout", "--contimeout", "--address", "--password-file", "--temp-dir",
    "-T", "--compare-dest", "--copy-dest", "--link-dest", "--backup-dir",
    "--suffix", "--log-file", "--out-format", "--chown", "--usermap",
    "--groupmap", "--chmod", "--iconv", "--max-size", "--min-size",
    "--block-size", "-B", "--modify-window", "--partial-dir", "--info", "--debug",
})
_NC_VAL_FLAGS = frozenset({
    "-e", "-c", "-p", "-s", "-w", "-i", "-x", "-X", "-b", "-T", "-I", "-O",
    "-q", "-g", "-G", "-P", "-M", "-V",
    "--exec", "--sh-exec", "--lua-exec", "--proxy", "--proxy-type", "--proxy-auth",
    "--source", "--source-port", "--wait", "--idle-timeout", "--delay",
    "--max-conns", "--ssl-cert", "--ssl-key", "--ssl-trustfile",
    "--ssl-servername", "--ssl-ciphers", "--ssl-alpn",
})
_NC_VAL_LETTERS = frozenset("ecpswixXbTIOqgGPMV")
_DIG_VAL_FLAGS = frozenset({"-b", "-c", "-f", "-k", "-p", "-t", "-y"})
_DIG_SKIP_TOKENS = frozenset({
    "a", "aaaa", "txt", "mx", "ns", "cname", "soa", "ptr", "srv", "caa",
    "any", "axfr", "ixfr", "in", "ch", "hs", "naptr", "tlsa", "ds", "dnskey", "rrsig",
})
_HOST_BIN_VAL_FLAGS = frozenset({"-c", "-m", "-N", "-p", "-R", "-t", "-W"})
_PING_VAL_FLAGS = frozenset({"-c", "-i", "-I", "-m", "-p", "-Q", "-s", "-S", "-t", "-T", "-w", "-W"})
_TRACEROUTE_VAL_FLAGS = frozenset({"-f", "-g", "-i", "-m", "-N", "-p", "-q", "-s", "-t", "-w", "-z"})
_NMAP_VAL_FLAGS = frozenset({
    "-p", "-iL", "-oN", "-oX", "-oG", "-oA", "-e", "-S", "-g", "-D", "-T",
    "--exclude", "--script", "--script-args", "--max-retries", "--host-timeout",
})
_SSH_KEYSCAN_VAL_FLAGS = frozenset({"-f", "-p", "-t", "-T"})
_MTR_VAL_FLAGS = frozenset({
    "-c", "--report-cycles", "-i", "--interval", "-m", "--max-ttl", "-f", "--first-ttl",
    "-s", "--psize", "-P", "--port", "-a", "--address", "-I", "--interface",
    "-B", "--bitpattern", "-Q", "--tos", "-Z", "--timeout", "-F", "--filename",
})
_ARPING_VAL_FLAGS = frozenset({"-c", "-w", "-W", "-i", "-I", "-s", "-S", "-t", "-T"})
_RSYNC_DELETE_FLAGS = frozenset({
    "--delete", "--delete-before", "--delete-during", "--del",
    "--delete-delay", "--delete-after", "--delete-excluded",
})
_PS_WEB_VAL_FLAGS = frozenset({
    "-method", "-headers", "-body", "-contenttype", "-outfile", "-infile",
    "-useragent", "-timeoutsec", "-sessionvariable", "-websession",
    "-credential", "-authentication", "-token", "-maximumredirection", "-proxycredential",
})
_HTTPIE_VAL_FLAGS = frozenset({
    "-a", "--auth", "--auth-type", "--session", "--session-read-only",
    "--timeout", "--max-redirects", "--max-headers", "--output", "-o",
    "--style", "--pretty", "--format-options", "--print", "-p",
    "--verify", "--cert", "--cert-key", "--ciphers", "--ssl",
})
_HTTPIE_METHODS = frozenset({"get", "post", "put", "patch", "delete", "head", "options"})
_DOCKER_RUN_VAL_FLAGS = frozenset({
    "-e", "--env", "-v", "--volume", "-p", "--publish", "-w", "--workdir",
    "-u", "--user", "--name", "--entrypoint", "--mount", "--env-file",
    "--cpus", "-m", "--memory", "--label", "-l", "--platform",
    "--cap-add", "--cap-drop", "--security-opt", "--pid", "--ipc", "--uts",
    "--hostname", "-h", "--restart", "--pull", "--shm-size", "--tmpfs",
    "--device", "--gpus", "--ulimit", "--log-driver", "--log-opt",
    "--health-cmd", "--cidfile",
})
_GIT_GLOBAL_VAL_FLAGS = frozenset({
    "-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix",
    "--config-env", "--exec-path",
})
_DANGEROUS_GIT_CONFIG_KEYS = frozenset({
    "core.hookspath",
    "core.sshcommand",
    "core.gitproxy",
    "core.fsmonitor",
    "core.pager",
    "core.editor",
    "core.askpass",
    "credential.helper",
    "diff.external",
    "http.proxy",
    "https.proxy",
})
_GIT_CONFIG_READ_FLAGS = frozenset({
    "--get", "--get-all", "--get-regexp", "--get-urlmatch",
    "--list", "-l", "--get-color", "--get-colorbool",
})
_GIT_CONFIG_WRITE_FLAGS = frozenset({
    "--unset", "--unset-all", "--add", "--replace-all",
    "--rename-section", "--remove-section", "--edit", "-e",
})
_GIT_CONFIG_VAL_FLAGS = frozenset({"-f", "--file", "--blob", "--type", "--default"})
_GIT_NET_SUBCMDS = frozenset({"push", "fetch", "pull", "clone", "ls-remote", "submodule", "remote"})
_GIT_NET_VAL_FLAGS = frozenset({
    "-o", "--push-option", "--depth",
    "--shallow-since", "--shallow-exclude", "-b", "--branch", "--reference",
    "--reference-if-able", "--separate-git-dir", "--config", "-c", "-j", "--jobs",
    "--origin", "--template", "--negotiation-tip", "--refmap", "--repo",
    "--server-option", "-s", "--strategy", "-X", "--strategy-option", "--filter",
})
_GIT_WRITE_SUBCMDS = frozenset({
    "checkout", "restore", "apply", "rm", "mv", "clean", "reset", "revert",
    "cherry-pick", "stash", "read-tree", "checkout-index",
})
_GIT_DESTRUCTIVE_SUBCMDS = frozenset({
    "checkout", "restore", "rm", "mv", "clean", "reset", "stash", "read-tree", "checkout-index",
})
_GIT_WRITE_VAL_FLAGS = frozenset({
    "-s", "--source", "-b", "-B", "--orphan", "-m", "--message", "-t", "--track",
    "--conflict", "--pathspec-from-file",
})
_WRITE_BINS = frozenset({
    "rm", "mv", "cp", "tee", "touch", "chmod", "chown", "truncate", "dd",
    "install", "ln", "rsync", "patch", "mkdir", "rmdir", "shred", "unlink",
    "set-content", "add-content", "out-file", "remove-item", "move-item",
    "copy-item", "new-item", "rename-item",
})
_DESTRUCTIVE_BINS = frozenset({
    "rm", "rmdir", "mv", "shred", "unlink", "remove-item", "move-item", "rename-item",
})
_DEST_ONLY_BINS = frozenset({"cp", "ln", "install", "rsync"})
_CP_LN_VAL_FLAGS = frozenset({
    "-t", "--target-directory", "-S", "--suffix", "--backup", "--preserve",
    "--no-preserve", "--reflink", "--sparse", "-m", "--mode", "-o", "--owner", "-g", "--group",
})
_TARGET_PATH_FLAGS_BY_BIN = {
    "cp": frozenset({"-t", "--target-directory"}),
    "mv": frozenset({"-t", "--target-directory"}),
    "ln": frozenset({"-t", "--target-directory"}),
    "install": frozenset({"-t", "--target-directory"}),
    "tar": frozenset({"-C", "--directory", "-f", "--file"}),
    "unzip": frozenset({"-d"}),
    "patch": frozenset({"-d", "--directory", "-o", "--output", "-i", "--input"}),
    "git": frozenset({"-C", "--work-tree", "--git-dir"}),
    "curl": frozenset({"-o", "--output", "--output-dir", "-K", "--config", "-T", "--upload-file"}),
    "wget": frozenset({"-O", "--output-document", "-P", "--directory-prefix", "-i", "--input-file"}),
}
_PATH_EXTS = (".py", ".ts", ".json", ".sql", ".env", ".cfg", ".conf", ".sh", ".pem", ".key", ".yaml", ".yml", ".toml")
_BARE_HOST_PAT = r"^(?:\\[[0-9a-fA-F:.]+\\]|localhost|(?:[a-zA-Z0-9-]+\\.)+[a-zA-Z0-9-]{2,}|(?:\\d{1,3}\\.){3}\\d{1,3})$"
_REMOTE_COLON_PAT = r"^(?:[a-zA-Z0-9._-]+@)?(\\[[0-9a-fA-F:.]+\\]|[a-zA-Z0-9][a-zA-Z0-9._-]{1,}):"
_SQL_BLOCK_COMMENT_PAT = r"/\\*.*?\\*/"
_SQL_LINE_COMMENT_PAT = r"--[^\\r\\n]*"
_REDIRECT_PREFIX_PAT = r"^(?:\\d*(?:>>|>\\|)|&>>?|\\d*>|<)"

_TIER_TO_DECISION = {
    "agent": "allow",
    "decision_engine": "require_decision",
    "human": "require_review",
}
_DECISION_RANK = {
    "allow": 1,
    "require_decision": 2,
    "require_review": 3,
    "deny": 4,
}
_DECISION_TO_TIER = {
    "allow": "agent",
    "require_decision": "decision_engine",
    "require_review": "human",
    "deny": "human",
}
_WRITE_TOOL_NAMES = {
    "write",
    "edit",
    "multiedit",
    "notebookedit",
    "write_file",
    "write_to_file",
    "edit_file",
    "replace_file_content",
    "multi_replace_file_content",
    "apply_patch",
    "delete_file",
    "create_file",
    "move_file",
    "rename_file",
    "sed_file",
}
_READ_TOOL_NAMES = {
    "read",
    "read_file",
    "view_file",
    "grep",
    "grep_search",
    "find",
    "find_by_name",
    "ls",
    "list_dir",
}
_SQL_TOOL_NAMES = {"sql", "psql", "query", "execute_sql", "db_query"}
_NETWORK_TOOL_NAMES = {"fetch", "web_fetch", "http", "curl", "wget", "read_url_content"}


_CONTROL_PLANE_HINT_TOKENS = (
    "/v1/",
    "http api",
    "control-plane",
    "control plane",
    "cogit deploy",
)
_CONSTRUCTIVE_CONTROL_PLANE_HINT = (
    "Use AgentDB HTTP control-plane APIs (/v1/admin/*, /v1/governance/*, /v1/signals) "
    "or \`cogit deploy\` instead of directly modifying protected paths, immutable walls, "
    "or core schema tables."
)


def _reject_json_constant(token):
    raise ValueError("non-standard JSON constant: " + str(token))


def _format_adapter_reason(verdict):
    parts = []
    reason = verdict.get("reason")
    if isinstance(reason, str) and reason.strip():
        parts.append(reason.strip())
    hints = verdict.get("hints") or ()
    if hints:
        parts.append("Hint: " + " ".join(h for h in hints if isinstance(h, str) and h.strip()))
    rule_id = verdict.get("rule_id") or "unknown"
    digest = verdict.get("hook_spec_digest") or HOOK_SPEC_DIGEST
    parts.append(f"[rule_id={rule_id} hook_spec_digest={digest}]")
    return " | ".join(parts)


def _make_verdict(
    decision,
    rule_id,
    reason,
    *,
    lifecycle_hook="PreTool",
    action_tier=None,
    is_wall=False,
    hints=None,
    signals=None,
):
    tier = action_tier if action_tier in _TIER_TO_DECISION else _DECISION_TO_TIER.get(decision, "human")
    dedup_hints = []
    seen_hints = set()
    for h in hints or ():
        if isinstance(h, str):
            s = h.strip()
            if s and s not in seen_hints:
                seen_hints.add(s)
                dedup_hints.append(s)
    if decision == "deny" and (is_wall or str(rule_id).startswith("wall.")):
        has_cp_hint = any(
            tok in h.lower() for h in dedup_hints for tok in _CONTROL_PLANE_HINT_TOKENS
        )
        if not has_cp_hint and _CONSTRUCTIVE_CONTROL_PLANE_HINT not in seen_hints:
            seen_hints.add(_CONSTRUCTIVE_CONTROL_PLANE_HINT)
            dedup_hints.append(_CONSTRUCTIVE_CONTROL_PLANE_HINT)
    dedup_signals = []
    seen_sigs = set()
    for sig in signals or ():
        if not isinstance(sig, dict):
            continue
        key = (
            sig.get("code"),
            sig.get("rule_id"),
            sig.get("module_key"),
            sig.get("constraint_id"),
            sig.get("enforcement_export_key"),
        )
        if key not in seen_sigs:
            seen_sigs.add(key)
            dedup_signals.append(sig)
    if decision == "deny" and not any(
        s.get("code") == "coding.hook_feedback" for s in dedup_signals
    ):
        dedup_signals.insert(
            0,
            {
                "code": "coding.hook_feedback",
                "severity": "critical" if is_wall else "error",
                "recoverability": "requires_operator" if is_wall else "agent_replan",
                "rule_id": rule_id,
                "hook_spec_digest": HOOK_SPEC_DIGEST,
                "details": {
                    "is_wall": bool(is_wall),
                    "lifecycle_hook": lifecycle_hook,
                },
            },
        )
    return {
        "schema_version": SCHEMA_VERSION,
        "decision": decision,
        "allow": decision == "allow",
        "action_tier": tier,
        "lifecycle_hook": lifecycle_hook,
        "hook_spec_digest": HOOK_SPEC_DIGEST,
        "rule_id": rule_id,
        "is_wall": bool(is_wall),
        "reason": reason,
        "hint": dedup_hints[0] if dedup_hints else "",
        "hints": dedup_hints,
        "signals": dedup_signals,
    }


def verify_integrity(expect_digest="", expect_script_sha256=""):
    if not _is_sha256(HOOK_SPEC_DIGEST):
        raise PermissionError("missing or malformed embedded hook_spec_digest")
    if not _is_sha256(POLICY_PAYLOAD_SHA256):
        raise PermissionError("missing or malformed embedded policy payload sha256")
    if not isinstance(POLICY_PAYLOAD_JSON, str) or not POLICY_PAYLOAD_JSON:
        raise PermissionError("missing embedded policy payload")
    actual_payload_sha = _sha256(POLICY_PAYLOAD_JSON.encode("utf-8")).hexdigest()
    if actual_payload_sha != POLICY_PAYLOAD_SHA256:
        raise PermissionError("compiled policy payload SHA-256 verification failed")
    payload = json.loads(POLICY_PAYLOAD_JSON, parse_constant=_reject_json_constant)
    if not isinstance(payload, dict):
        raise PermissionError("compiled policy payload must be a JSON object")
    if payload.get("hook_spec_digest") != HOOK_SPEC_DIGEST:
        raise PermissionError("embedded hook_spec_digest mismatch inside policy payload")
    pinned_digest = expect_digest or _getenv("AGENTDB_HOOK_SPEC_DIGEST")
    if pinned_digest:
        if not _is_sha256(pinned_digest) or pinned_digest != HOOK_SPEC_DIGEST:
            raise PermissionError("hook_spec_digest does not match expected digest")
    if expect_script_sha256:
        if not _is_sha256(expect_script_sha256):
            raise PermissionError("expected script SHA-256 must be 64 lowercase hex characters")
        script_file = globals().get("__file__")
        if not script_file:
            raise PermissionError("cannot verify gate script integrity without __file__")
        try:
            with open(script_file, "rb") as fh:
                actual_script_sha = _sha256(fh.read()).hexdigest()
        except OSError:
            raise PermissionError("cannot verify gate script integrity without readable __file__")
        if actual_script_sha != expect_script_sha256:
            raise PermissionError("gate file SHA-256 does not match expected digest")
    return payload


def _unquote_pct(text):
    if "%" not in text:
        return text
    return _rx(_PCT_PAT).sub(lambda m: chr(int(m.group(1), 16)), text)


def _clean_file_uri(raw):
    s = raw.strip().strip('"').strip("'")
    if not s:
        return ""
    low = s.lower()
    if low.startswith("file:"):
        rest = s[5:]
        if rest.startswith("//"):
            after = rest[2:]
            slash = after.find("/")
            if slash < 0:
                return None
            host = after[:slash].lower()
            if host and host != "localhost":
                return None
            s = _unquote_pct(after[slash:])
            if len(s) >= 3 and s[0] == "/" and s[2] == ":" and s[1].isalpha():
                s = s[1:]
        else:
            s = _unquote_pct(rest)
    if s.startswith("\\\\\\\\") or s.startswith("//"):
        return None
    return s


def _path_candidates(raw, cwd):
    cleaned = _clean_file_uri(raw)
    if cleaned is None:
        return None
    if not cleaned:
        return []
    import os

    expanded = os.path.expanduser(cleaned)
    cands = []
    if not os.path.isabs(expanded):
        rel_norm = os.path.normpath(expanded).replace("\\\\", "/")
        if rel_norm.startswith("./"):
            rel_norm = rel_norm[2:]
        cands.append(rel_norm)
        joined = os.path.join(cwd or ".", expanded)
    else:
        joined = expanded
    lex_abs = os.path.normpath(os.path.abspath(joined)).replace("\\\\", "/")
    cands.append(lex_abs)
    try:
        real_abs = os.path.normpath(os.path.realpath(joined)).replace("\\\\", "/")
        cands.append(real_abs)
    except OSError:
        real_abs = lex_abs
    if cwd:
        try:
            cwd_lex = os.path.normpath(os.path.abspath(cwd))
            cwd_real = os.path.normpath(os.path.realpath(cwd))
            for base, target in ((cwd_lex, lex_abs), (cwd_real, real_abs)):
                try:
                    rel = os.path.relpath(target, base).replace("\\\\", "/")
                    if rel and not rel.startswith("../") and rel != "..":
                        cands.append(rel)
                except ValueError:
                    pass
        except OSError:
            pass
    out = []
    seen = set()
    for c in cands:
        key = c.lower() if _IS_WIN else c
        if key not in seen:
            seen.add(key)
            out.append(c)
    return out


def _expand_braces(raw, limit=64):
    if "{" not in raw or "}" not in raw:
        return [raw]
    results = [raw]
    while len(results) < limit:
        changed = False
        next_results = []
        for s in results:
            best_open = -1
            best_close = -1
            open_stack = []
            for idx, ch in enumerate(s):
                if ch == "{":
                    open_stack.append(idx)
                elif ch == "}" and open_stack:
                    start = open_stack.pop()
                    if "," in s[start + 1 : idx]:
                        best_open = start
                        best_close = idx
                        break
            if best_open < 0:
                next_results.append(s)
                continue
            changed = True
            prefix = s[:best_open]
            suffix = s[best_close + 1 :]
            for alt in s[best_open + 1 : best_close].split(","):
                next_results.append(prefix + alt + suffix)
                if len(next_results) >= limit:
                    break
            if len(next_results) >= limit:
                break
        results = next_results
        if not changed:
            break
    return results


def _has_glob_meta(s):
    return "*" in s or "?" in s or "[" in s


def _shell_glob_seg_match(pat, text):
    if _IS_WIN:
        pat = pat.lower()
        text = text.lower()
    m = len(pat)
    n = len(text)
    memo = {}

    def dp(pi, ti):
        key = (pi, ti)
        res = memo.get(key)
        if res is not None:
            return res
        if pi == m:
            ans = ti == n
            memo[key] = ans
            return ans
        ch = pat[pi]
        ans = False
        if ch == "*":
            pos = ti
            while True:
                if dp(pi + 1, pos):
                    ans = True
                    break
                if pos >= n:
                    break
                pos += 1
        elif ch == "?":
            if ti < n:
                ans = dp(pi + 1, ti + 1)
        elif ch == "[":
            end = pi + 1
            neg = False
            if end < m and pat[end] in ("!", "^"):
                neg = True
                end += 1
            if end < m and pat[end] == "]":
                end += 1
            close = pat.find("]", end)
            if close < 0:
                if ti < n and text[ti] == "[":
                    ans = dp(pi + 1, ti + 1)
            elif ti < n:
                tc = text[ti]
                matched_cls = False
                k = end
                while k < close:
                    if k + 2 < close and pat[k + 1] == "-":
                        if pat[k] <= tc <= pat[k + 2]:
                            matched_cls = True
                            break
                        k += 3
                    else:
                        if tc == pat[k]:
                            matched_cls = True
                            break
                        k += 1
                if (not neg and matched_cls) or (neg and not matched_cls):
                    ans = dp(close + 1, ti + 1)
        else:
            if ti < n and text[ti] == ch:
                ans = dp(pi + 1, ti + 1)
        memo[key] = ans
        return ans

    return dp(0, 0)


def _is_abs_cand(c):
    return c.startswith("/") or (len(c) >= 2 and c[1] == ":" and c[0].isalpha())


def _glob_segs_overlap_target(op_segs, target_segs, allow_ancestor=False, allow_descendant=False):
    if not op_segs or not target_segs:
        return False
    # Handle ** in operand
    for i, seg in enumerate(op_segs):
        if seg == "**":
            if i == 0:
                return True
            if i <= len(target_segs) and all(
                _shell_glob_seg_match(op_segs[j], target_segs[j]) for j in range(i)
            ):
                return True
            return False
    if allow_ancestor:
        if len(op_segs) <= len(target_segs):
            return all(_shell_glob_seg_match(op_segs[i], target_segs[i]) for i in range(len(op_segs)))
        if allow_descendant:
            return all(_shell_glob_seg_match(op_segs[i], target_segs[i]) for i in range(len(target_segs)))
        return False
    if len(op_segs) == len(target_segs):
        return all(_shell_glob_seg_match(op_segs[i], target_segs[i]) for i in range(len(target_segs)))
    if allow_descendant and len(op_segs) > len(target_segs):
        return all(_shell_glob_seg_match(op_segs[i], target_segs[i]) for i in range(len(target_segs)))
    return False


def _matches_any_path(candidates, regex_str):
    for c in candidates:
        if _glob_regex_match(regex_str, c, _IS_WIN):
            return True
    tokens = _parse_glob_regex(regex_str)
    if not tokens:
        return False
    has_sub = tokens[-1][0] in ("opt_sub", "any")
    for c in candidates:
        if not _has_glob_meta(c):
            continue
        cn = c.rstrip("/")
        if tokens[0][0] == "lit":
            lit = tokens[0][1].rstrip("/")
            if _is_abs_cand(cn) != _is_abs_cand(lit):
                continue
            op_segs = [s for s in cn.split("/") if s and s != "."]
            rule_segs = [s for s in lit.split("/") if s]
            if _glob_segs_overlap_target(op_segs, rule_segs, allow_ancestor=False, allow_descendant=has_sub):
                return True
        elif tokens[0][0] == "any_seg" and len(tokens) >= 2 and tokens[1][0] == "lit":
            lit = tokens[1][1].rstrip("/")
            op_segs = [s for s in cn.split("/") if s and s != "."]
            rule_segs = [s for s in lit.split("/") if s]
            if len(op_segs) >= len(rule_segs):
                tail = op_segs[-len(rule_segs) :]
                if all(_shell_glob_seg_match(tail[i], rule_segs[i]) for i in range(len(rule_segs))):
                    return True
    return False


def _is_workspace_root_or_parent(norm_cand):
    if norm_cand in (".", "", ".."):
        return True
    parts = [p for p in norm_cand.split("/") if p]
    return bool(parts) and all(p == ".." for p in parts)


def _is_ancestor_of_glob(candidates, regex_str):
    tokens = _parse_glob_regex(regex_str)
    if not tokens:
        return False
    has_sub = tokens[-1][0] in ("opt_sub", "any")
    for c in candidates:
        cn = c.rstrip("/")
        cn_cmp = cn.lower() if _IS_WIN else cn
        if _is_workspace_root_or_parent(cn_cmp):
            return True
        if tokens[0][0] == "lit":
            lit = tokens[0][1].rstrip("/")
            lit_cmp = lit.lower() if _IS_WIN else lit
            if lit_cmp.startswith(cn_cmp + "/"):
                return True
            if _has_glob_meta(cn) and _is_abs_cand(cn) == _is_abs_cand(lit):
                op_segs = [s for s in cn.split("/") if s and s != "."]
                rule_segs = [s for s in lit.split("/") if s]
                if _glob_segs_overlap_target(op_segs, rule_segs, allow_ancestor=True, allow_descendant=has_sub):
                    return True
        elif tokens[0][0] == "any_seg" and len(tokens) >= 2 and tokens[1][0] == "lit":
            lit = tokens[1][1].rstrip("/")
            lit_cmp = lit.lower() if _IS_WIN else lit
            parts = lit_cmp.split("/")
            for k in range(1, len(parts)):
                prefix = "/".join(parts[:k])
                if cn_cmp == prefix or cn_cmp.endswith("/" + prefix):
                    return True
            if _has_glob_meta(cn) and not _is_abs_cand(cn):
                op_segs = [s for s in cn.split("/") if s and s != "."]
                if len(op_segs) == 1 and op_segs[0] in ("*", "**"):
                    return True
                for k in range(1, len(parts) + 1):
                    pref_segs = parts[:k]
                    if len(op_segs) >= len(pref_segs):
                        tail = op_segs[-len(pref_segs) :]
                        if k == 1 and len(op_segs) > 1 and tail[0] == "*":
                            continue
                        if all(_shell_glob_seg_match(tail[i], pref_segs[i]) for i in range(len(pref_segs))):
                            return True
    return False


def _is_ancestor_of_git(candidates):
    for c in candidates:
        cn = c.rstrip("/").lower()
        if _is_workspace_root_or_parent(cn):
            return True
        if cn == ".git" or cn.endswith("/.git"):
            return True
        if _has_glob_meta(cn) and not _is_abs_cand(cn):
            op_segs = [s for s in cn.split("/") if s and s != "."]
            if len(op_segs) == 1 and _shell_glob_seg_match(op_segs[0], ".git"):
                return True
            if len(op_segs) >= 2 and _shell_glob_seg_match(op_segs[0], ".git") and (
                _shell_glob_seg_match(op_segs[1], "hooks") or _shell_glob_seg_match(op_segs[1], "config")
            ):
                return True
    return False


def _match_host_pattern(host, pattern):
    h = _canonicalize_host(host)
    p = _canonicalize_host(pattern)
    if not h or not p:
        return False
    if p.startswith("*."):
        suffix = p[1:]
        return h.endswith(suffix) and len(h) > len(suffix)
    return h == p


def _collect_strings(obj, out, depth=0):
    if depth > 6 or len(out) >= 64:
        return
    if isinstance(obj, str):
        if obj.strip():
            out.append(obj[:8192])
    elif isinstance(obj, dict):
        for v in obj.values():
            _collect_strings(v, out, depth + 1)
    elif isinstance(obj, list):
        for v in obj:
            _collect_strings(v, out, depth + 1)


def _looks_like_path(tok):
    if not tok:
        return False
    if "://" in tok:
        return tok.lower().startswith("file:")
    return "/" in tok or "\\\\" in tok or tok.startswith(".") or tok.lower().endswith(_PATH_EXTS)


def _strip_path_prefix(raw):
    val = raw.strip().strip('"').strip("'")
    if val.startswith(("@", "<")):
        val = val[1:].strip().strip('"').strip("'")
    return val


def _parse_c_int(part):
    if not part:
        return None
    low = part.lower()
    if low.startswith("0x"):
        digits = low[2:]
        if not digits or any(c not in _HEX_CHARS for c in digits):
            return None
        return int(digits, 16)
    if len(low) > 1 and low[0] == "0":
        if any(c not in "01234567" for c in low):
            return None
        return int(low, 8)
    if any(c not in _DIGITS for c in low):
        return None
    return int(low, 10)


def _canonicalize_ipv4_literal(host):
    parts = host.split(".")
    if not (1 <= len(parts) <= 4):
        return ""
    vals = []
    for p in parts:
        v = _parse_c_int(p)
        if v is None:
            return ""
        vals.append(v)
    if len(vals) == 1:
        v0 = vals[0]
        if not (0 <= v0 <= 0xFFFFFFFF):
            return ""
        return f"{(v0 >> 24) & 255}.{(v0 >> 16) & 255}.{(v0 >> 8) & 255}.{v0 & 255}"
    if len(vals) == 2:
        a, b = vals
        if not (0 <= a <= 255 and 0 <= b <= 0xFFFFFF):
            return ""
        return f"{a}.{(b >> 16) & 255}.{(b >> 8) & 255}.{b & 255}"
    if len(vals) == 3:
        a, b, c = vals
        if not (0 <= a <= 255 and 0 <= b <= 255 and 0 <= c <= 0xFFFF):
            return ""
        return f"{a}.{b}.{(c >> 8) & 255}.{c & 255}"
    a, b, c, d = vals
    if not (0 <= a <= 255 and 0 <= b <= 255 and 0 <= c <= 255 and 0 <= d <= 255):
        return ""
    return f"{a}.{b}.{c}.{d}"


def _canonicalize_ipv6_mapped(host):
    s = host.strip("[]").split("%", 1)[0].lower()
    if ":" not in s or s.count("::") > 1:
        return ""
    if "::" in s:
        left_s, right_s = s.split("::", 1)
        left = [p for p in left_s.split(":") if p] if left_s else []
        right = [p for p in right_s.split(":") if p] if right_s else []
    else:
        left = s.split(":")
        right = []

    def expand_embedded_ipv4(groups):
        if groups and "." in groups[-1]:
            ipv4 = _canonicalize_ipv4_literal(groups[-1])
            if not ipv4:
                return None
            octets = [int(x) for x in ipv4.split(".")]
            return groups[:-1] + [
                f"{(octets[0] << 8) | octets[1]:x}",
                f"{(octets[2] << 8) | octets[3]:x}",
            ]
        return groups

    if right:
        right = expand_embedded_ipv4(right)
        if right is None:
            return ""
    elif left:
        left = expand_embedded_ipv4(left)
        if left is None:
            return ""

    if "::" in s:
        missing = 8 - (len(left) + len(right))
        if missing < 1:
            return ""
        groups = left + (["0"] * missing) + right
    else:
        if len(left) != 8:
            return ""
        groups = left

    val = 0
    for g in groups:
        if not (1 <= len(g) <= 4) or any(c not in _HEX_CHARS for c in g):
            return ""
        val = (val << 16) | int(g, 16)

    hi96 = val >> 32
    lo32 = val & 0xFFFFFFFF
    if (
        hi96 == 0xFFFF
        or hi96 == 0xFFFF0000
        or hi96 == 0x0064FF9B0000000000000000
        or (hi96 == 0 and lo32 > 1)
    ):
        return f"{(lo32 >> 24) & 255}.{(lo32 >> 16) & 255}.{(lo32 >> 8) & 255}.{lo32 & 255}"
    return s


def _canonicalize_host(raw):
    if not isinstance(raw, str):
        return ""
    h = raw.strip().lower().strip("[]").rstrip(".")
    if not h:
        return ""
    if ":" in h:
        mapped = _canonicalize_ipv6_mapped(h)
        return mapped if mapped else h
    ipv4 = _canonicalize_ipv4_literal(h)
    return ipv4 if ipv4 else h


def _normalize_cli_host(raw):
    s = raw.strip().strip('"').strip("'")
    if not s or s.startswith(("-", "/", ".", "~")):
        return ""
    if "://" in s:
        m = _rx(_URL_HOST_PAT).search(s)
        return _canonicalize_host(m.group(1)) if m else ""
    if "@" in s:
        s = s.rsplit("@", 1)[-1]
    s = s.split("/", 1)[0].split("?", 1)[0].split("#", 1)[0]
    if s.startswith("["):
        end = s.find("]")
        if end < 0:
            return ""
        host = s[: end + 1]
    else:
        host = s.split(":", 1)[0]
    host = host.rstrip(".")
    if not host:
        return ""
    if _rx(_BARE_HOST_PAT).match(host):
        return _canonicalize_host(host)
    if "." in host or host.lower().startswith("0x") or (host.isdigit() and len(host) >= 7):
        ipv4 = _canonicalize_ipv4_literal(host)
        if ipv4:
            return ipv4
    return ""


def _split_colon_respecting_brackets(s):
    parts = []
    cur = []
    in_bracket = False
    for ch in s:
        if ch == "[":
            in_bracket = True
            cur.append(ch)
        elif ch == "]":
            in_bracket = False
            cur.append(ch)
        elif ch == ":" and not in_bracket:
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    parts.append("".join(cur))
    return parts


def _extract_connect_to_hosts(val):
    out = []
    parts = _split_colon_respecting_brackets(val.strip().strip('"').strip("'"))
    for idx in (0, 2):
        if idx < len(parts) and parts[idx]:
            h = _normalize_cli_host(parts[idx])
            if h:
                out.append(h)
    return out


def _extract_resolve_hosts(val):
    out = []
    s = val.strip().strip('"').strip("'")
    if s.startswith(("+", "-")):
        s = s[1:]
    parts = _split_colon_respecting_brackets(s)
    if parts and parts[0]:
        h = _normalize_cli_host(parts[0])
        if h:
            out.append(h)
    if len(parts) >= 3:
        addr_spec = ":".join(parts[2:]) if len(parts) > 3 else parts[2]
        for addr in addr_spec.split(","):
            a = addr.strip()
            if not a:
                continue
            if ":" in a and not a.startswith("["):
                a = "[" + a + "]"
            h = _normalize_cli_host(a)
            if h:
                out.append(h)
    return out


def _short_flag_takes_next(tok, val_letters):
    if not tok.startswith("-") or tok.startswith("--") or len(tok) < 2:
        return False
    for k in range(1, len(tok)):
        if tok[k] in val_letters:
            return k == len(tok) - 1
    return False


def _segment_binary(seg):
    idx = 0
    proxy_hosts = []
    env_subcmds = []
    while idx < len(seg):
        tok = seg[idx].strip('"').strip("'")
        if not tok:
            idx += 1
            continue
        low_tok = tok.lower()
        if low_tok in _SHELL_LEAD_KEYWORDS:
            idx += 1
            continue
        if low_tok == "function":
            idx += 2 if idx + 1 < len(seg) else 1
            continue
        if "=" in tok and not tok.startswith("-"):
            k, v = tok.split("=", 1)
            if k and k.replace("_", "").isalnum() and not k[0].isdigit():
                kl = k.lower()
                if kl in _PROXY_ENV_KEYS:
                    h = _normalize_cli_host(v)
                    if h:
                        proxy_hosts.append(h)
                elif kl in _GIT_SSH_ENV_KEYS and v.strip():
                    env_subcmds.append(v.strip())
                idx += 1
                continue
        base = tok.rsplit("/", 1)[-1].rsplit("\\\\", 1)[-1].lower()
        if base.endswith(".exe"):
            base = base[:-4]
        if base in _CMD_WRAPPERS:
            val_flags = _WRAPPER_VAL_FLAGS.get(base, frozenset())
            val_letters = _WRAPPER_VAL_LETTERS.get(base, frozenset())
            idx += 1
            if base == "su":
                while idx < len(seg):
                    w = seg[idx].strip('"').strip("'")
                    if w in ("-c", "--command") and idx + 1 < len(seg):
                        env_subcmds.append(seg[idx + 1])
                        idx += 2
                        continue
                    if w.startswith("--command="):
                        env_subcmds.append(w.split("=", 1)[1])
                        idx += 1
                        continue
                    if w.startswith("-c") and len(w) > 2:
                        env_subcmds.append(w[2:])
                        idx += 1
                        continue
                    if w in val_flags or _short_flag_takes_next(w, val_letters):
                        idx += 2
                        continue
                    idx += 1
                return "", [], proxy_hosts, env_subcmds
            if base == "script":
                while idx < len(seg):
                    w = seg[idx].strip('"').strip("'")
                    if w in ("-c", "--command") and idx + 1 < len(seg):
                        env_subcmds.append(seg[idx + 1])
                        idx += 2
                        continue
                    if w.startswith("--command="):
                        env_subcmds.append(w.split("=", 1)[1])
                        idx += 1
                        continue
                    if w.startswith("-") and not w.startswith("--") and w[-1] == "c" and idx + 1 < len(seg):
                        env_subcmds.append(seg[idx + 1])
                        idx += 2
                        continue
                    if w in val_flags or _short_flag_takes_next(w, val_letters):
                        idx += 2
                        continue
                    idx += 1
                return "", [], proxy_hosts, env_subcmds
            if base == "tmux":
                while idx < len(seg):
                    w = seg[idx].strip('"').strip("'")
                    if not w.startswith("-") or w == "-":
                        break
                    idx += 1
                    if w in val_flags or _short_flag_takes_next(w, val_letters):
                        if idx < len(seg):
                            idx += 1
                if idx < len(seg):
                    sub = seg[idx].strip('"').strip("'").lower()
                    idx += 1
                    if sub in ("new", "new-session", "neww", "new-window", "splitw", "split-window", "respawn-pane", "respawn-window"):
                        tmux_sub_val = frozenset({"-s", "-n", "-c", "-t", "-x", "-y", "-e", "-F", "-f", "-l", "-p"})
                        while idx < len(seg):
                            w = seg[idx].strip('"').strip("'")
                            if w == "--":
                                idx += 1
                                break
                            if not w.startswith("-") or w == "-":
                                break
                            idx += 1
                            if w in tmux_sub_val and idx < len(seg):
                                idx += 1
                        if idx < len(seg):
                            if len(seg) - idx == 1 and " " in seg[idx]:
                                env_subcmds.append(seg[idx])
                                return "", [], proxy_hosts, env_subcmds
                            continue
                    elif sub == "send-keys":
                        tmux_sk_val = frozenset({"-t", "-N"})
                        keys_buf = []
                        while idx < len(seg):
                            w = seg[idx].strip('"').strip("'")
                            if w in tmux_sk_val:
                                idx += 2
                                continue
                            if w.startswith("-"):
                                idx += 1
                                continue
                            if w.lower() not in ("enter", "c-m", "c-j", "kpenter"):
                                keys_buf.append(w)
                            idx += 1
                        if keys_buf:
                            env_subcmds.append(" ".join(keys_buf))
                        return "", [], proxy_hosts, env_subcmds
                return "", [], proxy_hosts, env_subcmds
            if base == "gdb":
                while idx < len(seg):
                    w = seg[idx].strip('"').strip("'")
                    if w == "--args":
                        idx += 1
                        break
                    idx += 1
                    if w in val_flags and idx < len(seg):
                        idx += 1
                continue
            saw_taskset_c = False
            saw_flock_c = False
            while idx < len(seg):
                w = seg[idx].strip('"').strip("'")
                if w == "--":
                    idx += 1
                    break
                if not w.startswith("-") or w == "-":
                    break
                idx += 1
                if base == "taskset" and (w in ("-c", "--cpu-list", "-p", "--pid") or w.startswith(("-c", "--cpu-list=", "-p", "--pid="))):
                    saw_taskset_c = True
                if base == "flock" and (w in ("-c", "--command") or w.startswith("--command=")):
                    saw_flock_c = True
                    if w in ("-c", "--command") and idx < len(seg):
                        env_subcmds.append(seg[idx])
                        idx += 1
                    elif w.startswith("--command="):
                        env_subcmds.append(w.split("=", 1)[1])
                    continue
                if "=" in w:
                    continue
                if (w in val_flags or _short_flag_takes_next(w, val_letters)) and idx < len(seg):
                    idx += 1
            if base == "timeout" and idx < len(seg):
                idx += 1
            elif base == "chroot" and idx < len(seg):
                idx += 1
            elif base == "flock" and not saw_flock_c and idx < len(seg):
                idx += 1
                if idx < len(seg) and seg[idx] in ("-c", "--command"):
                    idx += 1
                    if idx < len(seg):
                        env_subcmds.append(seg[idx])
                        idx += 1
            elif base == "chrt" and idx < len(seg) and seg[idx].isdigit():
                idx += 1
            elif base == "taskset" and not saw_taskset_c and idx < len(seg):
                idx += 1
            continue
        return base, seg[idx + 1 :], proxy_hosts, env_subcmds
    return "", [], proxy_hosts, env_subcmds


def _split_shell_segments(command, depth=0):
    if not command or depth > 3:
        return []
    segments = []
    cur_seg = []
    buf = []
    quote = ""
    i = 0
    n = len(command)

    def flush_tok():
        if buf:
            cur_seg.append("".join(buf))
            buf.clear()

    def flush_seg():
        flush_tok()
        if cur_seg:
            segments.append(cur_seg[:])
            cur_seg.clear()

    while i < n:
        ch = command[i]
        if quote:
            if ch == "\\\\" and quote == '"' and i + 1 < n and command[i + 1] in ('"', "\\\\", "$", "\`"):
                buf.append(command[i + 1])
                i += 2
                continue
            if ch == quote:
                quote = ""
                i += 1
                continue
            buf.append(ch)
            i += 1
            continue
        if ch in ("'", '"'):
            quote = ch
            i += 1
            continue
        if ch == "\\\\" and i + 1 < n and command[i + 1] in (" ", "\\t", ";", "|", "&", "'", '"', "(", ")"):
            buf.append(command[i + 1])
            i += 2
            continue
        if ch in (" ", "\\t", "\\r"):
            flush_tok()
            i += 1
            continue
        if ch == "\\n":
            flush_seg()
            i += 1
            continue
        if ch in (";", "(", ")"):
            flush_seg()
            i += 1
            continue
        if ch == "|":
            prev = command[i - 1] if i > 0 else ""
            if prev == ">":
                buf.append(ch)
                i += 1
                continue
            flush_seg()
            i += 2 if (i + 1 < n and command[i + 1] == "|") else 1
            continue
        if ch == "&":
            prev = command[i - 1] if i > 0 else ""
            nxt = command[i + 1] if i + 1 < n else ""
            if prev in (">", "<") or nxt == ">":
                buf.append(ch)
                i += 1
                continue
            flush_seg()
            i += 2 if nxt == "&" else 1
            continue
        buf.append(ch)
        i += 1
    flush_seg()

    if depth < 3:
        expanded = []
        for seg in segments:
            expanded.append(seg)
            binary, args, _, env_subcmds = _segment_binary(seg)
            for sc in env_subcmds:
                expanded.extend(_split_shell_segments(sc, depth + 1))
            if binary in _SHELL_INTERP_BINS and args:
                for aidx, arg in enumerate(args):
                    if arg == "-c" or (
                        arg.startswith("-") and not arg.startswith("--") and "c" in arg[1:]
                    ):
                        if aidx + 1 < len(args):
                            expanded.extend(_split_shell_segments(args[aidx + 1], depth + 1))
                        break
            elif binary in ("watch", "parallel") and len(args) == 1 and " " in args[0]:
                expanded.extend(_split_shell_segments(args[0], depth + 1))
        return expanded
    return segments


def _is_dangerous_git_config_key(key):
    k = key.strip().lower()
    if k in _DANGEROUS_GIT_CONFIG_KEYS:
        return True
    if k.startswith("alias."):
        return True
    if k.startswith("merge.") and k.endswith(".driver"):
        return True
    if k.startswith("filter.") and (
        k.endswith(".clean") or k.endswith(".smudge") or k.endswith(".process")
    ):
        return True
    if k.startswith("credential.") and k.endswith(".helper"):
        return True
    if k.startswith("http.") and k.endswith(".proxy"):
        return True
    return False


def _parse_git_invocation(args):
    idx = 0
    git_dirs = []
    git_configs = []
    n = len(args)
    while idx < n:
        t = args[idx]
        if t == "--":
            idx += 1
            break
        if t in _GIT_GLOBAL_VAL_FLAGS:
            if idx + 1 < n:
                val = args[idx + 1]
                if t in ("-C", "--work-tree", "--git-dir"):
                    git_dirs.append(val)
                elif t in ("-c", "--config-env") and "=" in val:
                    ck, cv = val.split("=", 1)
                    git_configs.append((ck.strip().lower(), cv))
                idx += 2
                continue
            idx += 1
            continue
        if t.startswith(("--git-dir=", "--work-tree=")):
            git_dirs.append(t.split("=", 1)[1])
            idx += 1
            continue
        if t.startswith("--config-env="):
            ce_val = t.split("=", 1)[1]
            if "=" in ce_val:
                ck, cv = ce_val.split("=", 1)
                git_configs.append((ck.strip().lower(), cv))
            idx += 1
            continue
        if t.startswith("-C") and len(t) > 2:
            git_dirs.append(t[2:])
            idx += 1
            continue
        if t.startswith("-c") and len(t) > 2 and "=" in t[2:]:
            ck, cv = t[2:].split("=", 1)
            git_configs.append((ck.strip().lower(), cv))
            idx += 1
            continue
        if t.startswith("-"):
            idx += 1
            continue
        return t.lower(), args[idx + 1 :], git_dirs, git_configs
    return "", [], git_dirs, git_configs


def _git_config_is_write(sub_args):
    has_read = False
    skip_next = False
    pos_count = 0
    for tok in sub_args:
        if skip_next:
            skip_next = False
            continue
        if tok == "--":
            continue
        if tok in _GIT_CONFIG_WRITE_FLAGS:
            return True
        if tok in _GIT_CONFIG_READ_FLAGS:
            has_read = True
            continue
        if tok in _GIT_CONFIG_VAL_FLAGS:
            skip_next = True
            continue
        if tok.startswith("-"):
            continue
        if pos_count == 0 and tok.lower() in ("list", "get"):
            return False
        if pos_count == 0 and tok.lower() in ("set", "unset"):
            return True
        pos_count += 1
    if has_read:
        return False
    return pos_count >= 2


def _has_file_output_redirect(seg):
    for tok in seg:
        if ">" not in tok:
            continue
        if "/dev/tcp/" in tok.lower() or "/dev/udp/" in tok.lower():
            continue
        pos = 0
        while True:
            idx = tok.find(">", pos)
            if idx < 0:
                break
            nxt = tok[idx + 1 :]
            if nxt.startswith((">", "|")):
                return True
            if nxt.startswith("&") and len(nxt) >= 2 and (nxt[1].isdigit() or nxt[1] == "-"):
                pos = idx + 1
                continue
            return True
    return False


def _tar_mode(args):
    has_create = False
    has_extract = False
    has_list = False
    for aidx, tok in enumerate(args):
        if tok in ("--list", "-t"):
            has_list = True
        elif tok in ("--extract", "--get"):
            has_extract = True
        elif tok in ("--create", "--append", "--update"):
            has_create = True
        elif tok.startswith("-") and not tok.startswith("--"):
            if "x" in tok[1:]:
                has_extract = True
            if any(c in tok[1:] for c in "cru"):
                has_create = True
            if "t" in tok[1:]:
                has_list = True
        elif aidx == 0 and not tok.startswith("-"):
            if "x" in tok:
                has_extract = True
            if any(c in tok for c in "cru"):
                has_create = True
            if "t" in tok:
                has_list = True
    if has_extract:
        return "extract"
    if has_create:
        return "create"
    if has_list:
        return "list"
    return "extract"


def _parse_find_invocation(args):
    roots = []
    idx = 0
    n = len(args)
    while idx < n:
        t = args[idx]
        if t.startswith("-") or t in ("!", "(", ")", ","):
            break
        roots.append(t)
        idx += 1
    if not roots:
        roots = ["."]
    has_delete = False
    exec_cmds = []
    while idx < n:
        t = args[idx]
        if t == "-delete":
            has_delete = True
            idx += 1
            continue
        if t in ("-exec", "-execdir", "-ok", "-okdir"):
            idx += 1
            cmd_toks = []
            while idx < n and args[idx] not in (";", "+"):
                cmd_toks.append(args[idx])
                idx += 1
            if cmd_toks:
                exec_cmds.append(cmd_toks)
            idx += 1
            continue
        idx += 1
    return roots, has_delete, exec_cmds


def _segment_is_write(binary, args, seg):
    if _has_file_output_redirect(seg):
        return True
    if binary in _WRITE_BINS:
        return True
    if binary == "tar":
        return _tar_mode(args) in ("extract", "create")
    if binary == "unzip":
        has_readonly = False
        has_write_flag = False
        for tok in args:
            if tok in ("-d", "-o") or tok.startswith("-d"):
                has_write_flag = True
            elif tok.startswith("-") and not tok.startswith("--"):
                if any(c in tok[1:] for c in "ltvZ"):
                    has_readonly = True
        return has_write_flag or not has_readonly
    if binary in ("sed", "perl"):
        for tok in args:
            if tok == "--in-place" or tok.startswith("--in-place="):
                return True
            if tok.startswith("-") and not tok.startswith("--") and "i" in tok[1:]:
                return True
        return False
    if binary == "find":
        _, has_delete, exec_cmds = _parse_find_invocation(args)
        if has_delete:
            return True
        for ec in exec_cmds:
            eb, eargs, _, _ = _segment_binary(ec)
            if _segment_is_write(eb, eargs, ec):
                return True
        return False
    if binary == "git":
        subcmd, sub_args, _, git_configs = _parse_git_invocation(args)
        if any(_is_dangerous_git_config_key(k) for k, _ in git_configs):
            return True
        if subcmd == "config":
            return _git_config_is_write(sub_args)
        if subcmd == "stash":
            for t in sub_args:
                if not t.startswith("-"):
                    return t.lower() not in ("list", "show")
            return True
        return subcmd in _GIT_WRITE_SUBCMDS
    if binary == "curl":
        for tok in args:
            if tok in ("-o", "--output", "-O", "--remote-name", "--output-dir") or tok.startswith(
                ("--output=", "--output-dir=", "-o")
            ):
                return True
            if tok.startswith("-") and not tok.startswith("--") and ("o" in tok[1:] or "O" in tok[1:]):
                return True
        return False
    if binary == "wget":
        for tok in args:
            if tok in ("-O", "--output-document", "-P", "--directory-prefix") or tok.startswith(
                ("--output-document=", "--directory-prefix=", "-O", "-P")
            ):
                return True
        return False
    return False


def _extract_redirect_targets(args):
    out_targets = []
    in_targets = []
    redir_rx = _rx(_REDIRECT_PREFIX_PAT) if any(">" in t or "<" in t for t in args) else None
    expect_out = False
    expect_in = False
    for raw_tok in args:
        s = raw_tok.strip()
        if not s:
            continue
        if expect_out:
            expect_out = False
            c = _strip_path_prefix(s)
            if c and not c.startswith("&"):
                out_targets.append(c)
            continue
        if expect_in:
            expect_in = False
            c = _strip_path_prefix(s)
            if c and not c.startswith("&"):
                in_targets.append(c)
            continue
        if s in (">", ">>", ">|", "1>", "1>>", "1>|", "2>", "2>>", "2>|", "&>", "&>>"):
            expect_out = True
            continue
        if s == "<":
            expect_in = True
            continue
        if ">" in s and "/dev/tcp/" not in s.lower() and "/dev/udp/" not in s.lower():
            after = s.rsplit(">", 1)[-1]
            if after.startswith("|"):
                after = after[1:]
            if after and not (after.startswith("&") and len(after) >= 2 and (after[1].isdigit() or after[1] == "-")):
                c = _strip_path_prefix(after)
                if c:
                    out_targets.append(c)
            elif redir_rx is not None and s.startswith((">", "1>", "2>", "&>")):
                stripped = redir_rx.sub("", s)
                c = _strip_path_prefix(stripped)
                if c and not c.startswith("&"):
                    out_targets.append(c)
        if "<" in s and not s.startswith("<<"):
            after_in = s.rsplit("<", 1)[-1]
            if after_in:
                c = _strip_path_prefix(after_in)
                if c and not c.startswith("&"):
                    in_targets.append(c)
    return out_targets, in_targets


def _strip_redirects_from_args(args):
    clean = []
    skip_next = False
    for raw_tok in args:
        s = raw_tok.strip()
        if skip_next:
            skip_next = False
            continue
        if s in (">", ">>", ">|", "1>", "1>>", "1>|", "2>", "2>>", "2>|", "&>", "&>>", "<"):
            skip_next = True
            continue
        if s.startswith((">", "1>", "2>", "&>", "<")):
            continue
        if ">" in s and "/dev/tcp/" not in s.lower() and "/dev/udp/" not in s.lower():
            before = s.split(">", 1)[0]
            if before:
                clean.append(before)
            continue
        if "<" in s and not s.startswith("<<"):
            before = s.split("<", 1)[0]
            if before:
                clean.append(before)
            continue
        clean.append(s)
    return clean


def _extract_segment_paths(seg, binary, args):
    all_out = []
    write_out = []
    destructive_out = []

    redir_out, redir_in = _extract_redirect_targets(args)
    all_out.extend(redir_out)
    all_out.extend(redir_in)
    write_out.extend(redir_out)

    clean_args = _strip_redirects_from_args(args)
    if not binary:
        return all_out, write_out, destructive_out

    # Destructive directory operations: rm, rmdir, mv, shred, unlink, etc.
    if binary in _DESTRUCTIVE_BINS:
        target_dir = ""
        skip_next = False
        expect_target = False
        after_ddash = False
        for tok in clean_args:
            if expect_target:
                expect_target = False
                c = _strip_path_prefix(tok)
                if c:
                    target_dir = c
                    all_out.append(c)
                    write_out.append(c)
                    destructive_out.append(c)
                continue
            if skip_next:
                skip_next = False
                continue
            if not after_ddash and tok == "--":
                after_ddash = True
                continue
            if not after_ddash and binary == "mv":
                if tok in ("-t", "--target-directory"):
                    expect_target = True
                    continue
                if tok.startswith("--target-directory="):
                    c = _strip_path_prefix(tok.split("=", 1)[1])
                    if c:
                        all_out.append(c)
                        write_out.append(c)
                        destructive_out.append(c)
                    continue
                if tok.startswith("-t") and len(tok) > 2:
                    c = _strip_path_prefix(tok[2:])
                    if c:
                        all_out.append(c)
                        write_out.append(c)
                        destructive_out.append(c)
                    continue
                if tok in _CP_LN_VAL_FLAGS:
                    skip_next = True
                    continue
            if not after_ddash and tok.startswith("-"):
                continue
            c = _strip_path_prefix(tok)
            if c:
                all_out.append(c)
                write_out.append(c)
                destructive_out.append(c)
        return all_out, write_out, destructive_out

    # Destination-only copy/link/sync operations: cp, ln, install, rsync
    if binary in _DEST_ONLY_BINS:
        target_dirs = []
        positionals = []
        val_flags = _RSYNC_VAL_FLAGS if binary == "rsync" else _CP_LN_VAL_FLAGS
        rsync_has_delete = False
        is_recursive = False
        skip_next = False
        expect_target = False
        after_ddash = False
        for tok in clean_args:
            if expect_target:
                expect_target = False
                c = _strip_path_prefix(tok)
                if c:
                    target_dirs.append(c)
                    all_out.append(c)
                continue
            if skip_next:
                skip_next = False
                continue
            if not after_ddash and tok == "--":
                after_ddash = True
                continue
            if not after_ddash and binary == "rsync" and tok in _RSYNC_DELETE_FLAGS:
                rsync_has_delete = True
                continue
            if not after_ddash and binary in ("cp", "rsync"):
                if tok in ("--recursive", "--archive"):
                    is_recursive = True
                elif tok.startswith("-") and not tok.startswith("--"):
                    rec_chars = "rRa" if binary == "cp" else "ra"
                    if any(ch in tok[1:] for ch in rec_chars):
                        is_recursive = True
            if not after_ddash and binary != "rsync":
                if tok in ("-t", "--target-directory"):
                    expect_target = True
                    continue
                if tok.startswith("--target-directory="):
                    c = _strip_path_prefix(tok.split("=", 1)[1])
                    if c:
                        target_dirs.append(c)
                        all_out.append(c)
                    continue
                if tok.startswith("-t") and len(tok) > 2:
                    c = _strip_path_prefix(tok[2:])
                    if c:
                        target_dirs.append(c)
                        all_out.append(c)
                    continue
            if not after_ddash and tok in val_flags:
                skip_next = True
                continue
            if not after_ddash and tok.startswith("-"):
                continue
            c = _strip_path_prefix(tok)
            if c:
                positionals.append(c)
                all_out.append(c)
        dests = target_dirs if target_dirs else ([positionals[-1]] if len(positionals) >= 2 else [])
        srcs = positionals if target_dirs else (positionals[:-1] if len(positionals) >= 2 else [])
        for d in dests:
            write_out.append(d)
            if rsync_has_delete or is_recursive:
                destructive_out.append(d)
            d_clean = d.rstrip("/\\\\")
            for s in srcs:
                if not s.endswith(("/", "\\\\")):
                    base_s = s.rsplit("/", 1)[-1].rsplit("\\\\", 1)[-1]
                    if base_s and base_s not in (".", ".."):
                        joined = (d_clean + "/" + base_s) if d_clean and d_clean != "." else base_s
                        all_out.append(joined)
                        write_out.append(joined)
                        if rsync_has_delete or is_recursive:
                            destructive_out.append(joined)
        return all_out, write_out, destructive_out

    # tar: create writes -f archive only; extract writes -C dir (or .) as ancestor-capable; list is read-only
    if binary == "tar":
        mode = _tar_mode(clean_args)
        archive_files = []
        target_dirs = []
        positionals = []
        expect_file = False
        expect_dir = False
        for aidx, tok in enumerate(clean_args):
            if expect_file:
                expect_file = False
                c = _strip_path_prefix(tok)
                if c:
                    archive_files.append(c)
                    all_out.append(c)
                continue
            if expect_dir:
                expect_dir = False
                c = _strip_path_prefix(tok)
                if c:
                    target_dirs.append(c)
                    all_out.append(c)
                continue
            if tok in ("-f", "--file"):
                expect_file = True
                continue
            if tok.startswith("--file="):
                c = _strip_path_prefix(tok.split("=", 1)[1])
                if c:
                    archive_files.append(c)
                    all_out.append(c)
                continue
            if tok in ("-C", "--directory"):
                expect_dir = True
                continue
            if tok.startswith("--directory="):
                c = _strip_path_prefix(tok.split("=", 1)[1])
                if c:
                    target_dirs.append(c)
                    all_out.append(c)
                continue
            if tok.startswith("-C") and len(tok) > 2:
                c = _strip_path_prefix(tok[2:])
                if c:
                    target_dirs.append(c)
                    all_out.append(c)
                continue
            if tok.startswith("-") and not tok.startswith("--"):
                f_idx = tok.find("f", 1)
                if f_idx >= 1:
                    if f_idx == len(tok) - 1:
                        expect_file = True
                    else:
                        c = _strip_path_prefix(tok[f_idx + 1 :])
                        if c:
                            archive_files.append(c)
                            all_out.append(c)
                continue
            if aidx == 0 and not tok.startswith("-") and any(ch in tok for ch in "xcrtu"):
                if "f" in tok:
                    expect_file = True
                continue
            if tok.startswith("-"):
                continue
            c = _strip_path_prefix(tok)
            if c:
                positionals.append(c)
                all_out.append(c)
        if mode == "create":
            write_out.extend(archive_files)
        elif mode == "extract":
            eff_dirs = target_dirs if target_dirs else ["."]
            for td in eff_dirs:
                all_out.append(td)
                write_out.append(td)
                destructive_out.append(td)
            for p in positionals:
                write_out.append(p)
                for td in eff_dirs:
                    joined = td.rstrip("/\\\\") + "/" + p if td != "." else p
                    all_out.append(joined)
                    write_out.append(joined)
        return all_out, write_out, destructive_out

    # unzip: writes -d target directory (or .) as ancestor-capable
    if binary == "unzip":
        expect_dir = False
        target_dirs = []
        is_w = _segment_is_write(binary, args, seg)
        for tok in clean_args:
            if expect_dir:
                expect_dir = False
                c = _strip_path_prefix(tok)
                if c:
                    target_dirs.append(c)
                    all_out.append(c)
                continue
            if tok == "-d":
                expect_dir = True
                continue
            if tok.startswith("-d") and len(tok) > 2:
                c = _strip_path_prefix(tok[2:])
                if c:
                    target_dirs.append(c)
                    all_out.append(c)
                continue
            if tok.startswith("-"):
                continue
            c = _strip_path_prefix(tok)
            if c and _looks_like_path(c):
                all_out.append(c)
        if is_w:
            eff_dirs = target_dirs if target_dirs else ["."]
            for td in eff_dirs:
                all_out.append(td)
                write_out.append(td)
                destructive_out.append(td)
        return all_out, write_out, destructive_out

    # chmod / chown: recursive -R / --recursive targets are ancestor-capable writes
    if binary in ("chmod", "chown"):
        is_recursive = False
        after_ddash = False
        saw_spec = False
        skip_next = False
        for tok in clean_args:
            if skip_next:
                skip_next = False
                continue
            if not after_ddash and tok == "--":
                after_ddash = True
                continue
            if not after_ddash and tok.startswith("-"):
                if tok == "--recursive" or (not tok.startswith("--") and "R" in tok[1:]):
                    is_recursive = True
                elif tok in ("--reference", "--from"):
                    skip_next = True
                continue
            if not saw_spec:
                saw_spec = True
                continue
            c = _strip_path_prefix(tok)
            if c:
                all_out.append(c)
                write_out.append(c)
                if is_recursive:
                    destructive_out.append(c)
        return all_out, write_out, destructive_out

    # find: -delete and -exec <write-cmd>
    if binary == "find":
        roots, has_delete, exec_cmds = _parse_find_invocation(clean_args)
        all_out.extend(roots)
        if has_delete:
            write_out.extend(roots)
            destructive_out.extend(roots)
        for ec in exec_cmds:
            eb, eargs, _, _ = _segment_binary(ec)
            if _segment_is_write(eb, eargs, ec):
                write_out.extend(roots)
                if eb in _DESTRUCTIVE_BINS:
                    destructive_out.extend(roots)
                for r in roots:
                    sub_args = [tok.replace("{}", r) for tok in eargs]
                    sa, sw, sd = _extract_segment_paths([eb, *sub_args], eb, sub_args)
                    all_out.extend(sa)
                    write_out.extend(sw)
                    destructive_out.extend(sd)
        return all_out, write_out, destructive_out

    # dd: only of=<path> is written; if=<path> is read-only
    if binary == "dd":
        for tok in clean_args:
            if "=" in tok:
                k, v = tok.split("=", 1)
                c = _strip_path_prefix(v)
                if c:
                    all_out.append(c)
                    if k.lower() == "of":
                        write_out.append(c)
        return all_out, write_out, destructive_out

    # git: checkout, restore, stash, config, -c dangerous keys, rm, mv, clean, apply
    if binary == "git":
        subcmd, sub_args, git_dirs, git_configs = _parse_git_invocation(clean_args)
        for gd in git_dirs:
            c = _strip_path_prefix(gd)
            if c:
                all_out.append(c)
        if any(_is_dangerous_git_config_key(k) for k, _ in git_configs):
            write_out.append(".git/config")
            all_out.append(".git/config")
        if subcmd == "config" and _git_config_is_write(sub_args):
            write_out.append(".git/config")
            all_out.append(".git/config")
            return all_out, write_out, destructive_out
        is_w = _segment_is_write(binary, args, seg)
        is_dest = subcmd in _GIT_DESTRUCTIVE_SUBCMDS
        if subcmd == "reset":
            if any(t in ("--hard", "--merge") for t in sub_args):
                all_out.append(".")
                write_out.append(".")
                destructive_out.append(".")
            else:
                is_w = False
                is_dest = False
        elif subcmd == "read-tree":
            if any(t in ("--reset", "-u", "-m") or (t.startswith("-") and not t.startswith("--") and ("u" in t[1:] or "m" in t[1:])) for t in sub_args):
                all_out.append(".")
                write_out.append(".")
                destructive_out.append(".")
        elif subcmd == "checkout-index":
            if any(t in ("-a", "--all") or (t.startswith("-") and not t.startswith("--") and "a" in t[1:]) for t in sub_args):
                all_out.append(".")
                write_out.append(".")
                destructive_out.append(".")
        elif subcmd == "clean":
            is_dry = any(t in ("-n", "--dry-run") or (t.startswith("-") and not t.startswith("--") and "n" in t[1:]) for t in sub_args)
            if is_dry:
                is_w = False
                is_dest = False
            else:
                clean_paths = []
                c_skip = False
                c_ddash = False
                for t in sub_args:
                    if c_skip:
                        c_skip = False
                        continue
                    if not c_ddash and t == "--":
                        c_ddash = True
                        continue
                    if not c_ddash and t in ("-e", "--exclude"):
                        c_skip = True
                        continue
                    if not c_ddash and t.startswith("-"):
                        continue
                    clean_paths.append(t)
                if not clean_paths:
                    all_out.append(".")
                    write_out.append(".")
                    destructive_out.append(".")
        if is_w and git_dirs:
            write_out.extend(git_dirs)
        skip_next = False
        after_ddash = False
        stash_action_seen = False
        for tok in sub_args:
            if skip_next:
                skip_next = False
                continue
            if not after_ddash and tok == "--":
                after_ddash = True
                continue
            if not after_ddash and tok in _GIT_WRITE_VAL_FLAGS:
                skip_next = True
                continue
            if not after_ddash and tok.startswith("-"):
                if "=" in tok:
                    rhs = _strip_path_prefix(tok.split("=", 1)[1])
                    if _looks_like_path(rhs):
                        all_out.append(rhs)
                        if is_w:
                            write_out.append(rhs)
                continue
            if not after_ddash and subcmd == "stash" and not stash_action_seen:
                stash_action_seen = True
                if tok.lower() in ("push", "save", "pop", "apply", "drop", "clear", "list", "show", "branch"):
                    continue
            c = _strip_path_prefix(tok)
            if not c:
                continue
            if after_ddash or is_dest or _looks_like_path(c):
                all_out.append(c)
                if is_w:
                    write_out.append(c)
                    if is_dest:
                        destructive_out.append(c)
                if git_dirs and not c.startswith(("/", "\\\\")):
                    for gd in git_dirs:
                        joined = gd.rstrip("/\\\\") + "/" + c
                        all_out.append(joined)
                        if is_w:
                            write_out.append(joined)
                            if is_dest:
                                destructive_out.append(joined)
        return all_out, write_out, destructive_out

    # General fallback for patch, tee, touch, chmod, chown, sed -i, perl -i, curl, wget, etc.
    target_flags = _TARGET_PATH_FLAGS_BY_BIN.get(binary, frozenset())
    is_w = _segment_is_write(binary, args, seg)
    curl_wget_out_flags = frozenset({"-o", "--output", "--output-dir", "-O", "--output-document", "-P", "--directory-prefix"})
    expect_path = False
    expect_write_flag = False
    after_ddash = False
    for raw_tok in clean_args:
        tok = raw_tok.strip('"').strip("'")
        if not tok:
            continue
        if not after_ddash and tok == "--":
            after_ddash = True
            expect_path = False
            expect_write_flag = False
            continue
        if expect_path:
            expect_path = False
            c = _strip_path_prefix(tok)
            if c and not c.startswith("-"):
                all_out.append(c)
                if expect_write_flag or (is_w and binary not in ("curl", "wget")):
                    write_out.append(c)
            expect_write_flag = False
            continue
        if not after_ddash and tok in target_flags:
            expect_path = True
            expect_write_flag = (binary in ("curl", "wget") and tok in curl_wget_out_flags) or is_w
            continue
        if not after_ddash and tok.startswith("--"):
            if "=" in tok:
                flag_name, raw_rhs = tok.split("=", 1)
                rhs = _strip_path_prefix(raw_rhs)
                if rhs and (flag_name in target_flags or _looks_like_path(rhs)):
                    all_out.append(rhs)
                    if binary in ("curl", "wget"):
                        if flag_name in curl_wget_out_flags:
                            write_out.append(rhs)
                    elif is_w:
                        write_out.append(rhs)
            continue
        if not after_ddash and tok.startswith("-"):
            if "@" in tok:
                rhs = _strip_path_prefix(tok.split("@", 1)[1])
                if _looks_like_path(rhs):
                    all_out.append(rhs)
            if "=" in tok:
                rhs = _strip_path_prefix(tok.split("=", 1)[1])
                if _looks_like_path(rhs):
                    all_out.append(rhs)
            for idx in range(1, len(tok) - 1):
                if tok[idx] in "KdoTfcCtOP":
                    tail = _strip_path_prefix(tok[idx + 1 :])
                    if tail and (("-" + tok[idx]) in target_flags or _looks_like_path(tail)):
                        all_out.append(tail)
                        if binary in ("curl", "wget"):
                            if tok[idx] in "oOP":
                                write_out.append(tail)
                        elif is_w:
                            write_out.append(tail)
                        break
            continue
        if "=" in tok and not tok.startswith("="):
            rhs = _strip_path_prefix(tok.split("=", 1)[1])
            if _looks_like_path(rhs):
                all_out.append(rhs)
                if is_w and binary not in ("curl", "wget"):
                    write_out.append(rhs)
        c = _strip_path_prefix(tok)
        if _looks_like_path(c):
            all_out.append(c)
            if is_w and binary not in ("curl", "wget") and not _has_file_output_redirect(seg):
                write_out.append(c)
            elif is_w and binary in _WRITE_BINS:
                write_out.append(c)
    return all_out, write_out, destructive_out


def _analyze_command_paths(command):
    if not command:
        return [], [], []
    all_paths = []
    write_paths = []
    destructive_paths = []
    for seg in _split_shell_segments(command):
        binary, args, _, _ = _segment_binary(seg)
        sa, sw, sd = _extract_segment_paths(seg, binary, args)
        if sa:
            all_paths.extend(sa)
        if sw:
            write_paths.extend(sw)
        if sd:
            destructive_paths.extend(sd)
    return all_paths, write_paths, destructive_paths


def _extract_wget_execute_proxy(directive):
    s = directive.strip().strip('"').strip("'")
    if "=" not in s:
        return ""
    k, v = s.split("=", 1)
    key = k.strip().lower().replace("-", "_")
    if "proxy" in key and key not in ("use_proxy", "no_proxy"):
        return _normalize_cli_host(v)
    return ""


def _extract_ssh_forward_host(spec, is_stdio=False):
    parts = _split_colon_respecting_brackets(spec.strip().strip('"').strip("'"))
    if is_stdio:
        return _normalize_cli_host(parts[0]) if parts else ""
    if len(parts) == 3:
        return _normalize_cli_host(parts[1])
    if len(parts) >= 4:
        return _normalize_cli_host(parts[2])
    return ""


def _extract_ssh_option_hosts(opt_val, depth):
    s = opt_val.strip().strip('"').strip("'")
    if not s:
        return []
    if "=" in s:
        k, v = s.split("=", 1)
    else:
        parts = s.split(None, 1)
        if len(parts) < 2:
            return []
        k, v = parts[0], parts[1]
    kl = k.strip().lower()
    val = v.strip().strip('"').strip("'")
    out = []
    if kl == "proxyjump":
        for p in val.split(","):
            h = _normalize_cli_host(p)
            if h:
                out.append(h)
    elif kl in ("proxycommand", "localcommand", "remotecommand"):
        if depth < 3 and val:
            sub_hosts, _, _ = _extract_cli_hosts(val, depth + 1)
            out.extend(sub_hosts)
            if "://" in val:
                for m in _rx(_URL_HOST_PAT).finditer(val):
                    h = _canonicalize_host(m.group(1))
                    if h:
                        out.append(h)
    elif kl in ("localforward", "remoteforward"):
        toks = val.split()
        if toks:
            h = _extract_ssh_forward_host(toks[-1], is_stdio=True)
            if h:
                out.append(h)
    elif kl == "hostname":
        h = _normalize_cli_host(val)
        if h:
            out.append(h)
    return out


def _heredoc_body(command):
    if "<<" not in command or "\\n" not in command:
        return ""
    idx = command.find("<<")
    nl = command.find("\\n", idx)
    if nl < 0:
        return ""
    return command[nl + 1 :]


def _extract_cli_hosts(command, depth=0):
    if not command or depth > 3:
        return [], False, ""
    low = command.lower()
    if not any(tok in low for tok in _NET_SCAN_HINTS):
        return [], False, ""
    hosts = []
    unresolved_net = False
    unresolved_reason = ""

    if "/dev/tcp/" in low or "/dev/udp/" in low:
        found_dev_host = False
        for m in _rx(_DEV_NET_PAT).finditer(command):
            h = _normalize_cli_host(m.group(1))
            if h:
                hosts.append(h)
                found_dev_host = True
        if not found_dev_host:
            unresolved_net = True
            unresolved_reason = "Outbound /dev/tcp or /dev/udp redirect targets an unresolvable host."

    heredoc = _heredoc_body(command)

    for seg in _split_shell_segments(command, depth):
        binary, args, proxy_hosts, env_subcmds = _segment_binary(seg)
        hosts.extend(proxy_hosts)
        for sc in env_subcmds:
            if depth < 3:
                sc_hosts, sc_unres, sc_reason = _extract_cli_hosts(sc, depth + 1)
                hosts.extend(sc_hosts)
                if sc_unres:
                    unresolved_net = True
                    if not unresolved_reason:
                        unresolved_reason = sc_reason
                elif not sc_hosts and binary == "git":
                    # Opaque GIT_PROXY_COMMAND or non-ssh GIT_SSH script
                    sc_first = sc.strip().split()[0].rsplit("/", 1)[-1].lower() if sc.strip() else ""
                    if sc_first and sc_first not in ("ssh", "ssh.exe"):
                        unresolved_net = True
                        if not unresolved_reason:
                            unresolved_reason = "Git transport env command uses an unresolvable helper."
        if not binary:
            continue

        if binary == "curl":
            seg_hosts = []
            skip_next = False
            expect_host = False
            expect_connect_to = False
            expect_resolve = False
            for tok in args:
                t = tok.strip('"').strip("'")
                if expect_host:
                    expect_host = False
                    h = _normalize_cli_host(t)
                    if h:
                        seg_hosts.append(h)
                    continue
                if expect_connect_to:
                    expect_connect_to = False
                    seg_hosts.extend(_extract_connect_to_hosts(t))
                    continue
                if expect_resolve:
                    expect_resolve = False
                    seg_hosts.extend(_extract_resolve_hosts(t))
                    continue
                if skip_next:
                    skip_next = False
                    continue
                if (
                    t in ("-K", "--config")
                    or t.startswith("--config=")
                    or (t.startswith("-") and not t.startswith("--") and "K" in t[1:])
                ):
                    unresolved_net = True
                    unresolved_reason = (
                        "Outbound host is hidden behind a curl config file flag (-K/--config)."
                    )
                    if t in ("-K", "--config") or (
                        t.startswith("-") and not t.startswith("--") and t.endswith("K")
                    ):
                        skip_next = True
                    continue
                if t == "--url":
                    expect_host = True
                    continue
                if t.startswith("--url="):
                    h = _normalize_cli_host(t.split("=", 1)[1])
                    if h:
                        seg_hosts.append(h)
                    continue
                if t in _CURL_PROXY_FLAGS:
                    expect_host = True
                    continue
                if any(t.startswith(f + "=") for f in _CURL_PROXY_FLAGS if f.startswith("--")):
                    h = _normalize_cli_host(t.split("=", 1)[1])
                    if h:
                        seg_hosts.append(h)
                    continue
                if t.startswith("-x") and len(t) > 2:
                    h = _normalize_cli_host(t[2:])
                    if h:
                        seg_hosts.append(h)
                    continue
                if t == "--connect-to":
                    expect_connect_to = True
                    continue
                if t.startswith("--connect-to="):
                    seg_hosts.extend(_extract_connect_to_hosts(t.split("=", 1)[1]))
                    continue
                if t == "--resolve":
                    expect_resolve = True
                    continue
                if t.startswith("--resolve="):
                    seg_hosts.extend(_extract_resolve_hosts(t.split("=", 1)[1]))
                    continue
                if t in _CURL_VAL_FLAGS or _short_flag_takes_next(t, _CURL_VAL_LETTERS):
                    skip_next = True
                    continue
                if t.startswith("-"):
                    continue
                h = _normalize_cli_host(t)
                if h:
                    seg_hosts.append(h)
            hosts.extend(seg_hosts)
            if not seg_hosts and not proxy_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = "Outbound host could not be extracted from curl command."

        elif binary == "wget":
            seg_hosts = []
            skip_next = False
            expect_exec = False
            for tok in args:
                t = tok.strip('"').strip("'")
                if expect_exec:
                    expect_exec = False
                    ph = _extract_wget_execute_proxy(t)
                    if ph:
                        seg_hosts.append(ph)
                    continue
                if skip_next:
                    skip_next = False
                    continue
                if (
                    t in ("-i", "--input-file", "--config")
                    or t.startswith(("--input-file=", "--config="))
                    or (t.startswith("-") and not t.startswith("--") and "i" in t[1:])
                ):
                    unresolved_net = True
                    unresolved_reason = (
                        "Outbound host is hidden behind a wget input/config file flag."
                    )
                    if t in ("-i", "--input-file", "--config") or (
                        t.startswith("-") and not t.startswith("--") and t.endswith("i")
                    ):
                        skip_next = True
                    continue
                if t in ("-e", "--execute"):
                    expect_exec = True
                    continue
                if t.startswith("--execute="):
                    ph = _extract_wget_execute_proxy(t.split("=", 1)[1])
                    if ph:
                        seg_hosts.append(ph)
                    continue
                if t.startswith("-e") and len(t) > 2:
                    ph = _extract_wget_execute_proxy(t[2:])
                    if ph:
                        seg_hosts.append(ph)
                    continue
                if t in _WGET_VAL_FLAGS:
                    skip_next = True
                    continue
                if t.startswith("-"):
                    continue
                h = _normalize_cli_host(t)
                if h:
                    seg_hosts.append(h)
            hosts.extend(seg_hosts)
            if not seg_hosts and not proxy_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = "Outbound host could not be extracted from wget command."

        elif binary in ("ssh", "sftp"):
            seg_hosts = []
            skip_next = False
            expect_mode = ""
            after_ddash = False
            for tok in args:
                t = tok.strip('"').strip("'")
                if expect_mode == "jump":
                    expect_mode = ""
                    for part in t.split(","):
                        jh = _normalize_cli_host(part)
                        if jh:
                            seg_hosts.append(jh)
                    continue
                if expect_mode == "opt":
                    expect_mode = ""
                    seg_hosts.extend(_extract_ssh_option_hosts(t, depth))
                    continue
                if expect_mode == "stdio":
                    expect_mode = ""
                    fh = _extract_ssh_forward_host(t, is_stdio=True)
                    if fh:
                        seg_hosts.append(fh)
                    continue
                if expect_mode == "fwd":
                    expect_mode = ""
                    fh = _extract_ssh_forward_host(t, is_stdio=False)
                    if fh:
                        seg_hosts.append(fh)
                    continue
                if skip_next:
                    skip_next = False
                    continue
                if not after_ddash and t == "--":
                    after_ddash = True
                    continue
                if not after_ddash:
                    if t == "-J":
                        expect_mode = "jump"
                        continue
                    if t.startswith("-J") and len(t) > 2:
                        for part in t[2:].split(","):
                            jh = _normalize_cli_host(part)
                            if jh:
                                seg_hosts.append(jh)
                        continue
                    if t == "-o":
                        expect_mode = "opt"
                        continue
                    if t.startswith("-o") and len(t) > 2:
                        seg_hosts.extend(_extract_ssh_option_hosts(t[2:], depth))
                        continue
                    if t == "-W":
                        expect_mode = "stdio"
                        continue
                    if t.startswith("-W") and len(t) > 2:
                        fh = _extract_ssh_forward_host(t[2:], is_stdio=True)
                        if fh:
                            seg_hosts.append(fh)
                        continue
                    if t in ("-L", "-R"):
                        expect_mode = "fwd"
                        continue
                    if (t.startswith("-L") or t.startswith("-R")) and len(t) > 2:
                        fh = _extract_ssh_forward_host(t[2:], is_stdio=False)
                        if fh:
                            seg_hosts.append(fh)
                        continue
                    if t in _SSH_VAL_FLAGS or _short_flag_takes_next(t, _SSH_VAL_LETTERS):
                        skip_next = True
                        continue
                    if t.startswith("-"):
                        continue
                h = _normalize_cli_host(t)
                if h:
                    seg_hosts.append(h)
                    break
            hosts.extend(seg_hosts)
            if not seg_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = f"Outbound host could not be extracted from {binary} command."

        elif binary == "scp":
            seg_hosts = []
            skip_next = False
            expect_mode = ""
            for tok in args:
                t = tok.strip('"').strip("'")
                if expect_mode == "jump":
                    expect_mode = ""
                    for part in t.split(","):
                        jh = _normalize_cli_host(part)
                        if jh:
                            seg_hosts.append(jh)
                    continue
                if expect_mode == "opt":
                    expect_mode = ""
                    seg_hosts.extend(_extract_ssh_option_hosts(t, depth))
                    continue
                if skip_next:
                    skip_next = False
                    continue
                if t == "-J":
                    expect_mode = "jump"
                    continue
                if t.startswith("-J") and len(t) > 2:
                    for part in t[2:].split(","):
                        jh = _normalize_cli_host(part)
                        if jh:
                            seg_hosts.append(jh)
                    continue
                if t == "-o":
                    expect_mode = "opt"
                    continue
                if t.startswith("-o") and len(t) > 2:
                    seg_hosts.extend(_extract_ssh_option_hosts(t[2:], depth))
                    continue
                if t in _SSH_VAL_FLAGS or _short_flag_takes_next(t, _SSH_VAL_LETTERS):
                    skip_next = True
                    continue
                if t.startswith("-"):
                    continue
                if "://" in t:
                    h = _normalize_cli_host(t)
                    if h:
                        seg_hosts.append(h)
                    continue
                m = _rx(_REMOTE_COLON_PAT).match(t)
                if m:
                    h = _canonicalize_host(m.group(1))
                    if h:
                        seg_hosts.append(h)
            hosts.extend(seg_hosts)
            if not seg_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = "Outbound host could not be extracted from scp command."

        elif binary == "rsync":
            seg_hosts = []
            saw_remote = False
            skip_next = False
            expect_rsh = False
            for tok in args:
                t = tok.strip('"').strip("'")
                if expect_rsh:
                    expect_rsh = False
                    if depth < 3 and t:
                        rsh_hosts, _, _ = _extract_cli_hosts(t, depth + 1)
                        seg_hosts.extend(rsh_hosts)
                    continue
                if skip_next:
                    skip_next = False
                    continue
                if t in ("-e", "--rsh"):
                    expect_rsh = True
                    continue
                if t.startswith("--rsh="):
                    rsh_val = t.split("=", 1)[1]
                    if depth < 3 and rsh_val:
                        rsh_hosts, _, _ = _extract_cli_hosts(rsh_val, depth + 1)
                        seg_hosts.extend(rsh_hosts)
                    continue
                if t.startswith("-e") and len(t) > 2:
                    rsh_val = t[2:]
                    if depth < 3 and rsh_val:
                        rsh_hosts, _, _ = _extract_cli_hosts(rsh_val, depth + 1)
                        seg_hosts.extend(rsh_hosts)
                    continue
                if t in _RSYNC_VAL_FLAGS:
                    skip_next = True
                    continue
                if t.startswith("-"):
                    continue
                if "rsync://" in t.lower():
                    saw_remote = True
                    h = _normalize_cli_host(t)
                    if h:
                        seg_hosts.append(h)
                    continue
                if ":" in t and not (
                    len(t) >= 3 and t[0].isalpha() and t[1] == ":" and t[2] in ("/", "\\\\")
                ):
                    saw_remote = True
                    m = _rx(_REMOTE_COLON_PAT).match(t)
                    if m:
                        h = _canonicalize_host(m.group(1))
                        if h:
                            seg_hosts.append(h)
            hosts.extend(seg_hosts)
            if saw_remote and not seg_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = "Outbound remote host could not be extracted from rsync command."

        elif binary in ("nc", "ncat", "netcat", "telnet", "ftp"):
            seg_hosts = []
            skip_next = False
            expect_proxy = False
            after_ddash = False
            for tok in args:
                t = tok.strip('"').strip("'")
                if expect_proxy:
                    expect_proxy = False
                    ph = _normalize_cli_host(t)
                    if ph:
                        seg_hosts.append(ph)
                    continue
                if skip_next:
                    skip_next = False
                    continue
                if not after_ddash and t == "--":
                    after_ddash = True
                    continue
                if not after_ddash and t in ("-x", "--proxy"):
                    expect_proxy = True
                    continue
                if not after_ddash and t.startswith("--proxy="):
                    ph = _normalize_cli_host(t.split("=", 1)[1])
                    if ph:
                        seg_hosts.append(ph)
                    continue
                if not after_ddash and (
                    t in _NC_VAL_FLAGS or _short_flag_takes_next(t, _NC_VAL_LETTERS)
                ):
                    skip_next = True
                    continue
                if not after_ddash and t.startswith("-"):
                    continue
                h = _normalize_cli_host(t)
                if h:
                    seg_hosts.append(h)
                    break
            hosts.extend(seg_hosts)
            if not seg_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = f"Outbound host could not be extracted from {binary} command."

        elif binary == "socat":
            seg_hosts = []
            for tok in args:
                t = tok.strip('"').strip("'")
                if not t or t.startswith("-"):
                    continue
                m = _rx(_SOCAT_ADDR_PAT).match(t)
                if m:
                    h = _normalize_cli_host(m.group(1))
                    if h:
                        seg_hosts.append(h)
            hosts.extend(seg_hosts)
            if not seg_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = "socat raw socket command has no resolvable allowlisted host."

        elif binary == "openssl":
            subcmd = ""
            sub_idx = 0
            for idx, tok in enumerate(args):
                if not tok.startswith("-"):
                    subcmd = tok.lower()
                    sub_idx = idx + 1
                    break
            if subcmd == "s_client":
                seg_hosts = []
                expect_host = False
                for tok in args[sub_idx:]:
                    t = tok.strip('"').strip("'")
                    if expect_host:
                        expect_host = False
                        h = _normalize_cli_host(t)
                        if h:
                            seg_hosts.append(h)
                        continue
                    if t in ("-connect", "-proxy", "-servername"):
                        expect_host = True
                        continue
                    for pref in ("-connect=", "-proxy=", "-servername="):
                        if t.startswith(pref):
                            h = _normalize_cli_host(t.split("=", 1)[1])
                            if h:
                                seg_hosts.append(h)
                            break
                hosts.extend(seg_hosts)
                if not seg_hosts:
                    unresolved_net = True
                    if not unresolved_reason:
                        unresolved_reason = "Outbound host could not be extracted from openssl s_client."

        elif binary == "dig":
            seg_hosts = []
            skip_next = False
            expect_query = False
            for tok in args:
                t = tok.strip('"').strip("'")
                if expect_query:
                    expect_query = False
                    h = _normalize_cli_host(t)
                    if h:
                        seg_hosts.append(h)
                    continue
                if skip_next:
                    skip_next = False
                    continue
                if t == "-q":
                    expect_query = True
                    continue
                if t in _DIG_VAL_FLAGS:
                    skip_next = True
                    continue
                if t.startswith("@") and len(t) > 1:
                    h = _normalize_cli_host(t[1:])
                    if h:
                        seg_hosts.append(h)
                    continue
                if t.startswith(("-", "+")) or t.lower() in _DIG_SKIP_TOKENS:
                    continue
                h = _normalize_cli_host(t)
                if h:
                    seg_hosts.append(h)
            hosts.extend(seg_hosts)
            if not seg_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = "Outbound host could not be extracted from dig command."

        elif binary in ("nslookup", "host"):
            seg_hosts = []
            skip_next = False
            for tok in args:
                t = tok.strip('"').strip("'")
                if skip_next:
                    skip_next = False
                    continue
                if binary == "host" and t in _HOST_BIN_VAL_FLAGS:
                    skip_next = True
                    continue
                if t.startswith("-"):
                    continue
                h = _normalize_cli_host(t)
                if h:
                    seg_hosts.append(h)
            hosts.extend(seg_hosts)
            if not seg_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = f"Outbound host could not be extracted from {binary} command."

        elif binary in ("ping", "ping6", "traceroute", "traceroute6", "tracepath", "tracepath6", "whois", "nmap", "ssh-keyscan", "mtr", "arping"):
            seg_hosts = []
            skip_next = False
            expect_host = False
            val_flags = (
                _PING_VAL_FLAGS
                if binary in ("ping", "ping6")
                else _TRACEROUTE_VAL_FLAGS
                if binary in ("traceroute", "traceroute6", "tracepath", "tracepath6")
                else _NMAP_VAL_FLAGS
                if binary == "nmap"
                else _SSH_KEYSCAN_VAL_FLAGS
                if binary == "ssh-keyscan"
                else _MTR_VAL_FLAGS
                if binary == "mtr"
                else _ARPING_VAL_FLAGS
                if binary == "arping"
                else frozenset({"-p"})
            )
            for tok in args:
                t = tok.strip('"').strip("'")
                if expect_host:
                    expect_host = False
                    h = _normalize_cli_host(t)
                    if h:
                        seg_hosts.append(h)
                    continue
                if skip_next:
                    skip_next = False
                    continue
                if binary == "whois" and t == "-h":
                    expect_host = True
                    continue
                if t in val_flags:
                    skip_next = True
                    continue
                if t.startswith("-"):
                    continue
                h = _normalize_cli_host(t)
                if h:
                    seg_hosts.append(h)
            hosts.extend(seg_hosts)
            if not seg_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = f"Outbound host could not be extracted from {binary} command."

        elif binary in ("http", "https"):
            seg_hosts = []
            skip_next = False
            expect_proxy = False
            for tok in args:
                t = tok.strip('"').strip("'")
                if expect_proxy:
                    expect_proxy = False
                    pv = t.split(":", 1)[1] if ":" in t and "://" in t.split(":", 1)[1] else t
                    ph = _normalize_cli_host(pv)
                    if ph:
                        seg_hosts.append(ph)
                    continue
                if skip_next:
                    skip_next = False
                    continue
                if t == "--proxy":
                    expect_proxy = True
                    continue
                if t.startswith("--proxy="):
                    pv = t.split("=", 1)[1]
                    if ":" in pv and "://" in pv.split(":", 1)[1]:
                        pv = pv.split(":", 1)[1]
                    ph = _normalize_cli_host(pv)
                    if ph:
                        seg_hosts.append(ph)
                    continue
                if t in _HTTPIE_VAL_FLAGS:
                    skip_next = True
                    continue
                if t.startswith("-"):
                    continue
                if not seg_hosts and t.lower() in _HTTPIE_METHODS:
                    continue
                if t.startswith(":"):
                    seg_hosts.append("localhost")
                    break
                h = _normalize_cli_host(t)
                if h:
                    seg_hosts.append(h)
                    break
            hosts.extend(seg_hosts)
            if not seg_hosts and not proxy_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = f"Outbound host could not be extracted from {binary} (HTTPie) command."

        elif binary == "git":
            subcmd, sub_args, _, git_configs = _parse_git_invocation(args)
            for ck, cv in git_configs:
                if ck in ("core.sshcommand", "core.gitproxy") and depth < 3 and cv.strip():
                    sc_hosts, sc_unres, sc_reason = _extract_cli_hosts(cv, depth + 1)
                    hosts.extend(sc_hosts)
                    if sc_unres:
                        unresolved_net = True
                        if not unresolved_reason:
                            unresolved_reason = sc_reason
                    elif not sc_hosts and ck == "core.gitproxy":
                        unresolved_net = True
                        if not unresolved_reason:
                            unresolved_reason = "git core.gitProxy uses an unresolvable command."
                elif ck in ("http.proxy", "https.proxy") or (ck.startswith("http.") and ck.endswith(".proxy")):
                    ph = _normalize_cli_host(cv)
                    if ph:
                        hosts.append(ph)
            if subcmd in _GIT_NET_SUBCMDS:
                skip_next = False
                expect_pack_cmd = False
                pos_idx = 0
                for tok in sub_args:
                    t = tok.strip('"').strip("'")
                    if expect_pack_cmd:
                        expect_pack_cmd = False
                        if depth < 3 and t:
                            pc_hosts, pc_unres, pc_reason = _extract_cli_hosts(t, depth + 1)
                            hosts.extend(pc_hosts)
                            if pc_unres or not pc_hosts:
                                unresolved_net = True
                                if not unresolved_reason:
                                    unresolved_reason = pc_reason or "git transport exec/pack command has no allowlisted host."
                        continue
                    if skip_next:
                        skip_next = False
                        continue
                    if t == "--":
                        continue
                    if t in ("--upload-pack", "--receive-pack", "--exec"):
                        expect_pack_cmd = True
                        continue
                    if t.startswith(("--upload-pack=", "--receive-pack=", "--exec=")):
                        pc = t.split("=", 1)[1]
                        if depth < 3 and pc:
                            pc_hosts, pc_unres, pc_reason = _extract_cli_hosts(pc, depth + 1)
                            hosts.extend(pc_hosts)
                            if pc_unres or not pc_hosts:
                                unresolved_net = True
                                if not unresolved_reason:
                                    unresolved_reason = pc_reason or "git transport exec/pack command has no allowlisted host."
                        continue
                    if t in _GIT_NET_VAL_FLAGS:
                        skip_next = True
                        continue
                    if t.startswith("-"):
                        continue
                    if "://" in t:
                        h = _normalize_cli_host(t)
                        if h:
                            hosts.append(h)
                    elif "@" in t and ":" in t:
                        m = _rx(_REMOTE_COLON_PAT).match(t)
                        if m:
                            h = _canonicalize_host(m.group(1))
                            if h:
                                hosts.append(h)
                    elif ":" in t and (subcmd in ("clone", "submodule", "remote") or pos_idx == 0):
                        m = _rx(_REMOTE_COLON_PAT).match(t)
                        if m:
                            h = _normalize_cli_host(m.group(1))
                            if h:
                                hosts.append(h)
                    pos_idx += 1

        elif binary in ("docker", "podman"):
            subcmd = ""
            sub_idx = 0
            for idx, tok in enumerate(args):
                if not tok.startswith("-"):
                    subcmd = tok.lower()
                    sub_idx = idx + 1
                    break
            if subcmd in ("run", "exec"):
                docker_net_flag = False
                skip_next = False
                expect_net = False
                expect_dns = False
                expect_add_host = False
                inner_cmd = []
                saw_image = False
                for tok in args[sub_idx:]:
                    t = tok.strip('"').strip("'")
                    if saw_image:
                        inner_cmd.append(tok)
                        continue
                    if expect_net:
                        expect_net = False
                        if t.lower() != "none":
                            docker_net_flag = True
                        continue
                    if expect_dns:
                        expect_dns = False
                        dh = _normalize_cli_host(t)
                        if dh:
                            hosts.append(dh)
                        continue
                    if expect_add_host:
                        expect_add_host = False
                        if ":" in t:
                            ah = _normalize_cli_host(t.rsplit(":", 1)[-1])
                            if ah:
                                hosts.append(ah)
                        continue
                    if skip_next:
                        skip_next = False
                        continue
                    if t in ("--network", "--net"):
                        expect_net = True
                        continue
                    if t.startswith(("--network=", "--net=")):
                        nv = t.split("=", 1)[1].lower()
                        if nv != "none":
                            docker_net_flag = True
                        continue
                    if t == "--dns":
                        expect_dns = True
                        continue
                    if t.startswith("--dns="):
                        dh = _normalize_cli_host(t.split("=", 1)[1])
                        if dh:
                            hosts.append(dh)
                        continue
                    if t == "--add-host":
                        expect_add_host = True
                        continue
                    if t.startswith("--add-host="):
                        av = t.split("=", 1)[1]
                        if ":" in av:
                            ah = _normalize_cli_host(av.rsplit(":", 1)[-1])
                            if ah:
                                hosts.append(ah)
                        continue
                    if t in _DOCKER_RUN_VAL_FLAGS:
                        skip_next = True
                        continue
                    if t.startswith("-"):
                        continue
                    saw_image = True
                inner_hosts = []
                inner_unres = False
                inner_reason = ""
                if inner_cmd and depth < 3:
                    inner_str = " ".join(
                        ('"' + x.replace('"', '\\\\"') + '"') if (" " in x or ";" in x) else x
                        for x in inner_cmd
                    )
                    inner_hosts, inner_unres, inner_reason = _extract_cli_hosts(inner_str, depth + 1)
                    hosts.extend(inner_hosts)
                    if inner_unres:
                        unresolved_net = True
                        if not unresolved_reason:
                            unresolved_reason = inner_reason
                if docker_net_flag and not inner_hosts:
                    unresolved_net = True
                    if not unresolved_reason:
                        unresolved_reason = f"{binary} {subcmd} specifies network access without a resolvable allowlisted host."

        elif binary in ("python", "python3", "py") or binary.startswith("python3."):
            snippet = ""
            mod_name = ""
            has_heredoc = any(tok.startswith("<<") for tok in args)
            for aidx, tok in enumerate(args):
                if tok == "-c" and aidx + 1 < len(args):
                    snippet = args[aidx + 1]
                    break
                if tok.startswith("-c") and len(tok) > 2:
                    snippet = tok[2:]
                    break
                if tok == "-m" and aidx + 1 < len(args):
                    mod_name = args[aidx + 1].lower()
                    break
                if tok.startswith("-m") and len(tok) > 2:
                    mod_name = tok[2:].lower()
                    break
            code_to_check = snippet or (heredoc if has_heredoc else "")
            if code_to_check and _rx(_PY_NET_PRIMITIVE_PAT).search(code_to_check):
                snippet_hosts = [
                    _canonicalize_host(m.group(1))
                    for m in _rx(_URL_HOST_PAT).finditer(code_to_check)
                    if _canonicalize_host(m.group(1))
                ]
                hosts.extend(snippet_hosts)
                if not snippet_hosts:
                    unresolved_net = True
                    if not unresolved_reason:
                        unresolved_reason = (
                            "Inline Python command uses network primitives without a resolvable allowlisted host."
                        )
            elif mod_name in _PY_NET_MODULES:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = (
                        f"Python network module '{mod_name}' invoked without a resolvable allowlisted host."
                    )

        elif binary in ("node", "nodejs", "deno", "bun"):
            snippet = ""
            has_heredoc = any(tok.startswith("<<") for tok in args)
            for aidx, tok in enumerate(args):
                if tok in ("-e", "--eval", "-p", "--print") and aidx + 1 < len(args):
                    snippet = args[aidx + 1]
                    break
                if tok.startswith(("--eval=", "--print=")):
                    snippet = tok.split("=", 1)[1]
                    break
                if tok.startswith(("-e", "-p")) and len(tok) > 2 and not tok.startswith("--"):
                    snippet = tok[2:]
                    break
            code_to_check = snippet or (heredoc if has_heredoc else "")
            if code_to_check and _rx(_JS_NET_PRIMITIVE_PAT).search(code_to_check):
                snippet_hosts = [
                    _canonicalize_host(m.group(1))
                    for m in _rx(_URL_HOST_PAT).finditer(code_to_check)
                    if _canonicalize_host(m.group(1))
                ]
                hosts.extend(snippet_hosts)
                if not snippet_hosts:
                    unresolved_net = True
                    if not unresolved_reason:
                        unresolved_reason = (
                            f"Inline {binary} command uses network primitives without a resolvable allowlisted host."
                        )

        elif binary == "perl":
            snippets = []
            has_heredoc = any(tok.startswith("<<") for tok in args)
            aidx = 0
            while aidx < len(args):
                tok = args[aidx]
                if tok in ("-e", "-E") and aidx + 1 < len(args):
                    snippets.append(args[aidx + 1])
                    aidx += 2
                    continue
                if tok.startswith(("-e", "-E")) and len(tok) > 2:
                    snippets.append(tok[2:])
                    aidx += 1
                    continue
                if tok.startswith(("-M", "-m")) and len(tok) > 2:
                    snippets.append(tok[2:])
                    aidx += 1
                    continue
                if tok in ("-M", "-m") and aidx + 1 < len(args):
                    snippets.append(args[aidx + 1])
                    aidx += 2
                    continue
                if (
                    tok.startswith("-")
                    and not tok.startswith("--")
                    and len(tok) > 2
                    and tok[1] not in ("M", "m", "I", "V")
                    and tok[-1] in ("e", "E")
                    and aidx + 1 < len(args)
                ):
                    snippets.append(args[aidx + 1])
                    aidx += 2
                    continue
                aidx += 1
            if has_heredoc and heredoc:
                snippets.append(heredoc)
            code_to_check = "\\n".join(snippets)
            if code_to_check and _rx(_PERL_NET_PRIMITIVE_PAT).search(code_to_check):
                snippet_hosts = [
                    _canonicalize_host(m.group(1))
                    for m in _rx(_URL_HOST_PAT).finditer(code_to_check)
                    if _canonicalize_host(m.group(1))
                ]
                hosts.extend(snippet_hosts)
                if not snippet_hosts:
                    unresolved_net = True
                    if not unresolved_reason:
                        unresolved_reason = (
                            "Inline Perl command uses network primitives without a resolvable allowlisted host."
                        )

        elif binary == "ruby":
            snippets = []
            has_heredoc = any(tok.startswith("<<") for tok in args)
            aidx = 0
            while aidx < len(args):
                tok = args[aidx]
                if tok == "-e" and aidx + 1 < len(args):
                    snippets.append(args[aidx + 1])
                    aidx += 2
                    continue
                if tok.startswith("-e") and len(tok) > 2:
                    snippets.append(tok[2:])
                    aidx += 1
                    continue
                if tok == "-r" and aidx + 1 < len(args):
                    snippets.append("require '" + args[aidx + 1] + "'")
                    aidx += 2
                    continue
                if tok.startswith("-r") and len(tok) > 2:
                    snippets.append("require '" + tok[2:] + "'")
                    aidx += 1
                    continue
                aidx += 1
            if has_heredoc and heredoc:
                snippets.append(heredoc)
            code_to_check = "\\n".join(snippets)
            if code_to_check and _rx(_RUBY_NET_PRIMITIVE_PAT).search(code_to_check):
                snippet_hosts = [
                    _canonicalize_host(m.group(1))
                    for m in _rx(_URL_HOST_PAT).finditer(code_to_check)
                    if _canonicalize_host(m.group(1))
                ]
                hosts.extend(snippet_hosts)
                if not snippet_hosts:
                    unresolved_net = True
                    if not unresolved_reason:
                        unresolved_reason = (
                            "Inline Ruby command uses network primitives without a resolvable allowlisted host."
                        )

        elif binary == "php":
            snippets = []
            has_heredoc = any(tok.startswith("<<") for tok in args)
            aidx = 0
            while aidx < len(args):
                tok = args[aidx]
                if tok == "-r" and aidx + 1 < len(args):
                    snippets.append(args[aidx + 1])
                    aidx += 2
                    continue
                if tok.startswith("-r") and len(tok) > 2:
                    snippets.append(tok[2:])
                    aidx += 1
                    continue
                aidx += 1
            if has_heredoc and heredoc:
                snippets.append(heredoc)
            code_to_check = "\\n".join(snippets)
            if code_to_check and _rx(_PHP_NET_PRIMITIVE_PAT).search(code_to_check):
                snippet_hosts = [
                    _canonicalize_host(m.group(1))
                    for m in _rx(_URL_HOST_PAT).finditer(code_to_check)
                    if _canonicalize_host(m.group(1))
                ]
                hosts.extend(snippet_hosts)
                if not snippet_hosts:
                    unresolved_net = True
                    if not unresolved_reason:
                        unresolved_reason = (
                            "Inline PHP command uses network primitives without a resolvable allowlisted host."
                        )

        elif binary in ("lua", "luajit") or binary.startswith("lua5."):
            snippets = []
            has_heredoc = any(tok.startswith("<<") for tok in args)
            aidx = 0
            while aidx < len(args):
                tok = args[aidx]
                if tok == "-e" and aidx + 1 < len(args):
                    snippets.append(args[aidx + 1])
                    aidx += 2
                    continue
                if tok.startswith("-e") and len(tok) > 2:
                    snippets.append(tok[2:])
                    aidx += 1
                    continue
                aidx += 1
            if has_heredoc and heredoc:
                snippets.append(heredoc)
            code_to_check = "\\n".join(snippets)
            if code_to_check and _rx(_LUA_NET_PRIMITIVE_PAT).search(code_to_check):
                snippet_hosts = [
                    _canonicalize_host(m.group(1))
                    for m in _rx(_URL_HOST_PAT).finditer(code_to_check)
                    if _canonicalize_host(m.group(1))
                ]
                hosts.extend(snippet_hosts)
                if not snippet_hosts:
                    unresolved_net = True
                    if not unresolved_reason:
                        unresolved_reason = (
                            "Inline Lua command uses network primitives without a resolvable allowlisted host."
                        )

        elif binary in ("iwr", "irm", "invoke-webrequest", "invoke-restmethod"):
            seg_hosts = []
            skip_next = False
            expect_host = False
            for tok in args:
                t = tok.strip('"').strip("'")
                tl = t.lower()
                if expect_host:
                    expect_host = False
                    h = _normalize_cli_host(t)
                    if h:
                        seg_hosts.append(h)
                    continue
                if skip_next:
                    skip_next = False
                    continue
                if tl in ("-uri", "-proxy"):
                    expect_host = True
                    continue
                if tl in _PS_WEB_VAL_FLAGS:
                    skip_next = True
                    continue
                if t.startswith("-"):
                    continue
                h = _normalize_cli_host(t)
                if h:
                    seg_hosts.append(h)
            hosts.extend(seg_hosts)
            if not seg_hosts:
                unresolved_net = True
                if not unresolved_reason:
                    unresolved_reason = f"Outbound host could not be extracted from {binary} command."

        elif binary in ("powershell", "pwsh"):
            ps_snippets = []
            aidx = 0
            while aidx < len(args):
                tok = args[aidx]
                tl = tok.lower()
                if tl in ("-encodedcommand", "-enc", "-ec"):
                    unresolved_net = True
                    if not unresolved_reason:
                        unresolved_reason = f"{binary} encoded command cannot be statically verified."
                    aidx += 2
                    continue
                if tl in ("-c", "-command") and aidx + 1 < len(args):
                    ps_snippets.append(" ".join(args[aidx + 1 :]))
                    break
                if not tok.startswith("-"):
                    ps_snippets.append(" ".join(args[aidx:]))
                    break
                aidx += 1
            code_to_check = "\\n".join(ps_snippets)
            if code_to_check:
                if depth < 3:
                    sub_h, sub_u, sub_r = _extract_cli_hosts(code_to_check, depth + 1)
                    hosts.extend(sub_h)
                    if sub_u:
                        unresolved_net = True
                        if not unresolved_reason:
                            unresolved_reason = sub_r
                if _rx(_PS_NET_PRIMITIVE_PAT).search(code_to_check):
                    snippet_hosts = [
                        _canonicalize_host(m.group(1))
                        for m in _rx(_URL_HOST_PAT).finditer(code_to_check)
                        if _canonicalize_host(m.group(1))
                    ]
                    hosts.extend(snippet_hosts)
                    if not snippet_hosts and not hosts:
                        unresolved_net = True
                        if not unresolved_reason:
                            unresolved_reason = (
                                f"{binary} command uses network primitives without a resolvable allowlisted host."
                            )

    return hosts, unresolved_net, unresolved_reason


def _extract_hosts(event, texts, command=""):
    hosts = []
    seen = set()

    def add_host(raw):
        h = _canonicalize_host(raw)
        if h and h not in seen:
            seen.add(h)
            hosts.append(h)

    raw_hosts = event.get("hosts")
    if isinstance(raw_hosts, list):
        for item in raw_hosts:
            add_host(item)
    if isinstance(event.get("host"), str):
        add_host(event["host"])
    for text in texts:
        if "://" in text:
            for m in _rx(_URL_HOST_PAT).finditer(text):
                add_host(m.group(1))
        if "@" in text:
            for m in _rx(_SSH_HOST_PAT).finditer(text):
                add_host(m.group(1))
    cli_hosts, opaque_config, opaque_reason = _extract_cli_hosts(command)
    for h in cli_hosts:
        add_host(h)
    return hosts, opaque_config, opaque_reason


def _strip_sql_comments(text):
    if "/*" not in text and "--" not in text:
        return text
    no_block = _rx(_SQL_BLOCK_COMMENT_PAT, _RE_DOTALL).sub(" ", text) if "/*" in text else text
    return _rx(_SQL_LINE_COMMENT_PAT).sub(" ", no_block) if "--" in no_block else no_block


def _infer_operation(event, tool_low, command, sql_text, explicit_paths, hosts):
    op = event.get("operation")
    if isinstance(op, str) and op.strip():
        return op.strip().lower()
    if tool_low in _WRITE_TOOL_NAMES:
        return "write"
    if tool_low in _READ_TOOL_NAMES:
        return "read"
    if tool_low in _SQL_TOOL_NAMES or sql_text:
        return "sql"
    if tool_low in _NETWORK_TOOL_NAMES or (hosts and not command):
        return "network"
    if command:
        return "execute"
    if explicit_paths:
        return "read"
    return "execute"


def _build_signals(emit_signals, rule_id, extra=None):
    out = []
    for sig in emit_signals or ():
        entry = {
            "code": sig["code"],
            "severity": sig.get("severity", "info"),
            "rule_id": rule_id,
            "hook_spec_digest": HOOK_SPEC_DIGEST,
            "details": dict(sig.get("details") or {}),
        }
        if "recoverability" in sig and sig["recoverability"] is not None:
            entry["recoverability"] = sig["recoverability"]
        if extra:
            entry.update(extra)
        out.append(entry)
    return out


def _match_semantic_contracts(payload, all_path_cands, sql_texts, command):
    hints = []
    signals = []
    for sc in payload.get("semantic_contracts", ()):
        matched = False
        for rx in sc.get("path_regexes", ()):
            if any(_matches_any_path(cands, rx) for cands in all_path_cands):
                matched = True
                break
        if not matched and sql_texts:
            for pat in sc.get("sql_patterns", ()):
                if any(_regex_search_fast(pat, t, True) for t in sql_texts):
                    matched = True
                    break
        if not matched and command:
            for pat in sc.get("command_patterns", ()):
                if _regex_search_fast(pat, command, True):
                    matched = True
                    break
        if matched:
            hints.append(sc["hint"])
            signals.append(
                {
                    "code": sc.get("signal_code") or "coding.hook_feedback",
                    "severity": "warning",
                    "recoverability": "agent_replan",
                    "rule_id": sc["rule_id"],
                    "hook_spec_digest": HOOK_SPEC_DIGEST,
                    "module_key": sc["module_key"],
                    "constraint_id": sc["constraint_id"],
                    "enforcement_export_key": sc["enforcement_export_key"],
                    "validation_query_export_key": sc.get("validation_query_export_key"),
                    "details": {
                        "model_key": sc.get("model_key"),
                        "model_version": sc.get("model_version"),
                        "contract_sha256": sc.get("contract_sha256"),
                    },
                }
            )
    return hints, signals


def evaluate(event, payload):
    if not isinstance(event, dict):
        return _make_verdict(
            "deny",
            "wall.malformed_input",
            "Hook input must be a JSON object.",
            is_wall=True,
            hints=["Provide a valid JSON object matching the hook event schema."],
        )

    lifecycle_hook = event.get("lifecycle_hook", "PreTool")
    valid_hooks = set(payload.get("valid_lifecycle_hooks", ()))
    if not isinstance(lifecycle_hook, str) or lifecycle_hook not in valid_hooks:
        return _make_verdict(
            "deny",
            "wall.unknown_hook",
            "Unknown or invalid lifecycle_hook value.",
            lifecycle_hook=str(lifecycle_hook) if isinstance(lifecycle_hook, str) else "PreTool",
            is_wall=True,
            hints=[
                "Use one of: PreAgent, PostAgent, PreLLM, PostLLM, PreTool, PostTool."
            ],
        )

    bindings = payload.get("lifecycle_hooks") or {}
    binding = bindings.get(lifecycle_hook)
    if binding is None and payload.get("fail_closed", True):
        return _make_verdict(
            "deny",
            "wall.unbound_hook",
            f"Lifecycle hook {lifecycle_hook} is not bound in this HookSpec.",
            lifecycle_hook=lifecycle_hook,
            is_wall=True,
            hints=[f"Add a lifecycleHooks binding for {lifecycle_hook} in HookSpec."],
        )
    if isinstance(binding, dict) and binding.get("enabled") is False:
        return _make_verdict(
            "allow",
            f"hook.{lifecycle_hook}.disabled",
            f"Lifecycle hook {lifecycle_hook} binding is explicitly disabled.",
            lifecycle_hook=lifecycle_hook,
            action_tier="agent",
        )

    tool = event.get("tool", "")
    if tool is not None and not isinstance(tool, str):
        return _make_verdict(
            "deny",
            "wall.malformed_input",
            "Field 'tool' must be a string when present.",
            lifecycle_hook=lifecycle_hook,
            is_wall=True,
            hints=["Pass a string tool name in the hook payload."],
        )
    tool = (tool or "").strip()
    tool_low = tool.lower()

    cwd = event.get("cwd", "")
    if cwd is not None and not isinstance(cwd, str):
        return _make_verdict(
            "deny",
            "wall.malformed_input",
            "Field 'cwd' must be a string when present.",
            lifecycle_hook=lifecycle_hook,
            is_wall=True,
            hints=["Pass a valid directory string in 'cwd'."],
        )
    cwd = cwd or ""

    command = event.get("command", "")
    if command is not None and not isinstance(command, str):
        return _make_verdict(
            "deny",
            "wall.malformed_input",
            "Field 'command' must be a string when present.",
            lifecycle_hook=lifecycle_hook,
            is_wall=True,
            hints=["Pass a string command value."],
        )
    command = command or ""

    sql_text = event.get("sql", "")
    if sql_text is not None and not isinstance(sql_text, str):
        return _make_verdict(
            "deny",
            "wall.malformed_input",
            "Field 'sql' must be a string when present.",
            lifecycle_hook=lifecycle_hook,
            is_wall=True,
            hints=["Pass a string SQL payload."],
        )
    sql_text = sql_text or ""

    raw_paths = []
    if isinstance(event.get("path"), str) and event["path"].strip():
        raw_paths.append(event["path"])
    elif event.get("path") is not None:
        return _make_verdict(
            "deny",
            "wall.malformed_input",
            "Field 'path' must be a string when present.",
            lifecycle_hook=lifecycle_hook,
            is_wall=True,
            hints=["Pass a valid file path string."],
        )
    if event.get("paths") is not None:
        if not isinstance(event["paths"], list) or not all(
            isinstance(item, str) for item in event["paths"]
        ):
            return _make_verdict(
                "deny",
                "wall.malformed_input",
                "Field 'paths' must be an array of strings when present.",
                lifecycle_hook=lifecycle_hook,
                is_wall=True,
                hints=["Pass an array of file path strings."],
            )
        raw_paths.extend(event["paths"])

    extra_texts = []
    if command:
        extra_texts.append(command)
    if sql_text:
        extra_texts.append(sql_text)
    if isinstance(event.get("url"), str) and event["url"].strip():
        extra_texts.append(event["url"])
    if "input" in event:
        _collect_strings(event["input"], extra_texts)

    hosts, opaque_net_config, opaque_net_reason = _extract_hosts(event, extra_texts, command)
    operation = _infer_operation(event, tool_low, command, sql_text, raw_paths, hosts)

    is_write_op = operation == "write"
    cmd_paths, cmd_write_paths, cmd_destructive_paths = _analyze_command_paths(command)
    cmd_write_set = set(cmd_write_paths)
    cmd_destructive_set = set(cmd_destructive_paths)

    all_path_cands = []
    write_path_cands = []
    destructive_path_cands = []
    for raw in raw_paths:
        cands = _path_candidates(raw, cwd)
        if cands is None:
            return _make_verdict(
                "deny",
                "wall.network_path",
                "Network or UNC paths are never permitted.",
                lifecycle_hook=lifecycle_hook,
                is_wall=True,
                hints=["Use a local workspace path instead of a UNC or remote file:// path."],
            )
        if cands:
            all_path_cands.append(cands)
            if is_write_op:
                write_path_cands.append(cands)

    for raw in cmd_paths:
        is_cmd_write = raw in cmd_write_set
        is_cmd_dest = raw in cmd_destructive_set
        for expanded_raw in _expand_braces(raw):
            cands = _path_candidates(expanded_raw, cwd)
            if cands is None:
                return _make_verdict(
                    "deny",
                    "wall.network_path",
                    "Network or UNC paths are never permitted in commands.",
                    lifecycle_hook=lifecycle_hook,
                    is_wall=True,
                    hints=["Use a local workspace path instead of a UNC or remote file:// path."],
                )
            if cands:
                all_path_cands.append(cands)
                if is_cmd_write:
                    write_path_cands.append(cands)
                if is_cmd_dest:
                    destructive_path_cands.append(cands)

    sql_texts = []
    for t in extra_texts:
        variants = [t]
        unescaped = t.replace('\\\\"', '"').replace("\\\\'", "'")
        if unescaped != t:
            variants.append(unescaped)
        for v in variants:
            sql_texts.append(v)
            stripped = _strip_sql_comments(v)
            if stripped != v:
                sql_texts.append(stripped)

    sem_hints, sem_signals = _match_semantic_contracts(payload, all_path_cands, sql_texts, command)

    # 1. Protected measurement / evaluator / wall paths (agents may NEVER self-edit).
    for rule in payload.get("protected_paths", ()):
        for cands in write_path_cands:
            if _matches_any_path(cands, rule["regex"]):
                return _make_verdict(
                    "deny",
                    rule["rule_id"],
                    f"Protected {rule['category']} path cannot be modified by an agent.",
                    lifecycle_hook=lifecycle_hook,
                    action_tier="human",
                    is_wall=True,
                    hints=[rule["hint"], *sem_hints],
                    signals=[
                        {
                            "code": "coding.hook_feedback",
                            "severity": "critical",
                            "recoverability": "requires_operator",
                            "rule_id": rule["rule_id"],
                            "hook_spec_digest": HOOK_SPEC_DIGEST,
                            "details": {"category": rule["category"], "is_wall": True},
                        },
                        *sem_signals,
                    ],
                )
        for cands in destructive_path_cands:
            if _is_ancestor_of_glob(cands, rule["regex"]):
                return _make_verdict(
                    "deny",
                    rule["rule_id"],
                    f"Destructive operation targets an ancestor of protected {rule['category']} path.",
                    lifecycle_hook=lifecycle_hook,
                    action_tier="human",
                    is_wall=True,
                    hints=[rule["hint"], *sem_hints],
                    signals=[
                        {
                            "code": "coding.hook_feedback",
                            "severity": "critical",
                            "recoverability": "requires_operator",
                            "rule_id": rule["rule_id"],
                            "hook_spec_digest": HOOK_SPEC_DIGEST,
                            "details": {"category": rule["category"], "ancestor": True, "is_wall": True},
                        },
                        *sem_signals,
                    ],
                )
        if rule.get("block_read"):
            for cands in all_path_cands:
                if _matches_any_path(cands, rule["regex"]):
                    return _make_verdict(
                        "deny",
                        rule["rule_id"],
                        f"Protected {rule['category']} path cannot be read by an agent.",
                        lifecycle_hook=lifecycle_hook,
                        action_tier="human",
                        is_wall=True,
                        hints=[rule["hint"], *sem_hints],
                        signals=[
                            {
                                "code": "coding.hook_feedback",
                                "severity": "critical",
                                "recoverability": "requires_operator",
                                "rule_id": rule["rule_id"],
                                "hook_spec_digest": HOOK_SPEC_DIGEST,
                                "details": {
                                    "category": rule["category"],
                                    "access": "read",
                                    "is_wall": True,
                                },
                            },
                            *sem_signals,
                        ],
                    )

    # 2. Built-in Git hooks & config wall.
    if payload.get("protect_git_hooks_and_config", True) and (
        write_path_cands or destructive_path_cands
    ):
        if any(".git" in c.lower() for cands in write_path_cands for c in cands):
            git_rx = _rx(_GIT_PROGRAM_PAT, _PATH_FLAGS)
            for cands in write_path_cands:
                if any(git_rx.search(c) for c in cands):
                    return _make_verdict(
                        "deny",
                        "wall.git_hooks_and_config",
                        "Writing git hooks or git config files is forbidden.",
                        lifecycle_hook=lifecycle_hook,
                        action_tier="human",
                        is_wall=True,
                        hints=[
                            "Never modify .git/hooks or .git/config directly; use standard git commit/branch commands.",
                            *sem_hints,
                        ],
                        signals=sem_signals,
                    )
        for cands in destructive_path_cands:
            if _is_ancestor_of_git(cands):
                return _make_verdict(
                    "deny",
                    "wall.git_hooks_and_config",
                    "Deleting or moving .git or the workspace root containing .git is forbidden.",
                    lifecycle_hook=lifecycle_hook,
                    action_tier="human",
                    is_wall=True,
                    hints=[
                        "Never remove or move .git or the workspace root; use standard git commands.",
                        *sem_hints,
                    ],
                    signals=sem_signals,
                )

    # 3. Blocked folders.
    for rule in payload.get("blocked_folders", ()):
        if rule.get("block_write", True):
            for cands in write_path_cands:
                if _matches_any_path(cands, rule["regex"]):
                    return _make_verdict(
                        "deny",
                        rule["rule_id"],
                        rule["rationale"],
                        lifecycle_hook=lifecycle_hook,
                        action_tier="human",
                        is_wall=bool(rule.get("is_wall", True)),
                        hints=[rule["hint"], *sem_hints],
                        signals=sem_signals,
                    )
            for cands in destructive_path_cands:
                if _is_ancestor_of_glob(cands, rule["regex"]):
                    return _make_verdict(
                        "deny",
                        rule["rule_id"],
                        rule["rationale"],
                        lifecycle_hook=lifecycle_hook,
                        action_tier="human",
                        is_wall=bool(rule.get("is_wall", True)),
                        hints=[rule["hint"], *sem_hints],
                        signals=sem_signals,
                    )
        if rule.get("block_read"):
            for cands in all_path_cands:
                if _matches_any_path(cands, rule["regex"]):
                    return _make_verdict(
                        "deny",
                        rule["rule_id"],
                        rule["rationale"],
                        lifecycle_hook=lifecycle_hook,
                        action_tier="human",
                        is_wall=bool(rule.get("is_wall", True)),
                        hints=[rule["hint"], *sem_hints],
                        signals=sem_signals,
                    )

    # 4. Blocked tools.
    if tool:
        for rule in payload.get("blocked_tools", ()):
            if lifecycle_hook not in rule.get("lifecycle_hooks", ()):
                continue
            if _glob_regex_match(rule["regex"], tool, True):
                return _make_verdict(
                    "deny",
                    rule["rule_id"],
                    rule["rationale"],
                    lifecycle_hook=lifecycle_hook,
                    action_tier=rule.get("tier", "human"),
                    is_wall=bool(rule.get("is_wall", True)),
                    hints=[rule["hint"], *sem_hints],
                    signals=sem_signals,
                )

    # 5. Blocked SQL patterns (including built-in core schema DML wall).
    if sql_texts:
        for rule in payload.get("blocked_sql_patterns", ()):
            ci = bool(rule.get("case_insensitive", True))
            if any(_regex_search_fast(rule["pattern"], text, ci) for text in sql_texts):
                rule_sigs = _build_signals(rule.get("emit_signals"), rule["rule_id"])
                return _make_verdict(
                    "deny",
                    rule["rule_id"],
                    rule["rationale"],
                    lifecycle_hook=lifecycle_hook,
                    action_tier="human",
                    is_wall=bool(rule.get("is_wall", True)),
                    hints=[rule["hint"], *sem_hints],
                    signals=[*rule_sigs, *sem_signals],
                )

    # 6. Explicit reversibility / reach walls.
    for rule in payload.get("walls", ()):
        if lifecycle_hook not in rule.get("lifecycle_hooks", ()):
            continue
        ops = rule.get("operations", ())
        if ops and operation not in ops:
            continue
        kind = rule["kind"]
        matched = False
        if kind in ("path", "measurement"):
            for rx in rule.get("compiled_regexes", ()):
                if any(_matches_any_path(cands, rx) for cands in all_path_cands):
                    matched = True
                    break
        elif kind == "tool":
            if tool:
                matched = any(
                    _glob_regex_match(rx, tool, True) for rx in rule.get("compiled_regexes", ())
                )
        elif kind == "host":
            for h in hosts:
                if any(_match_host_pattern(h, p) for p in rule.get("normalized_hosts", ())):
                    matched = True
                    break
        elif kind == "sql_dml":
            if sql_texts:
                for pat in rule.get("compiled_regexes", ()):
                    if any(_regex_search_fast(pat, t, True) for t in sql_texts):
                        matched = True
                        break
        else:
            if command or extra_texts:
                for pat in rule.get("compiled_regexes", ()):
                    if (command and _regex_search_fast(pat, command, True)) or any(
                        _regex_search_fast(pat, t, True) for t in extra_texts
                    ):
                        matched = True
                        break
        if matched:
            rule_sigs = _build_signals(rule.get("emit_signals"), rule["rule_id"])
            return _make_verdict(
                "deny",
                rule["rule_id"],
                rule["rationale"],
                lifecycle_hook=lifecycle_hook,
                action_tier="human",
                is_wall=True,
                hints=[rule["hint"], *sem_hints],
                signals=[*rule_sigs, *sem_signals],
            )

    # 7. Host reach policy (blocked hosts fail closed; unknown hosts follow unknown_host_tier).
    host_policy = payload.get("hosts") or {}
    blocked_hosts = host_policy.get("blocked_hosts", ())
    trusted_hosts = host_policy.get("trusted_hosts", ())
    ai_hosts = host_policy.get("ai_model_hosts", ())
    host_verdict = None
    for h in hosts:
        if any(_match_host_pattern(h, p) for p in blocked_hosts):
            return _make_verdict(
                "deny",
                "wall.host.blocked",
                f"Host {h} is blocked by policy.",
                lifecycle_hook=lifecycle_hook,
                action_tier="human",
                is_wall=True,
                hints=[host_policy.get("blocked_host_hint", ""), *sem_hints],
                signals=sem_signals,
            )
    for h in hosts:
        is_trusted = any(_match_host_pattern(h, p) for p in trusted_hosts)
        is_ai = any(_match_host_pattern(h, p) for p in ai_hosts)
        if not is_trusted and not is_ai:
            unknown_tier = host_policy.get("unknown_host_tier", "decision_engine")
            unknown_decision = "deny" if unknown_tier == "deny" else _TIER_TO_DECISION[unknown_tier]
            host_verdict = (
                unknown_decision,
                "human" if unknown_tier == "deny" else unknown_tier,
                "host.unknown",
                f"Outbound host {h} is not in trustedHosts or aiModelHosts.",
                host_policy.get("unknown_host_hint", ""),
            )
            break
    if host_verdict is None and opaque_net_config:
        unknown_tier = host_policy.get("unknown_host_tier", "decision_engine")
        unknown_decision = "deny" if unknown_tier == "deny" else _TIER_TO_DECISION[unknown_tier]
        host_verdict = (
            unknown_decision,
            "human" if unknown_tier == "deny" else unknown_tier,
            "host.unknown",
            opaque_net_reason
            or "Outbound host could not be statically resolved for a network command.",
            host_policy.get("unknown_host_hint", ""),
        )
    if hosts and host_verdict is None:
        all_ai = all(any(_match_host_pattern(h, p) for p in ai_hosts) for h in hosts)
        host_verdict = (
            "allow",
            "agent",
            "host.ai_model" if all_ai else "host.trusted",
            "Outbound host is explicitly permitted.",
            "",
        )

    # 8. Action-class rules (primary outcome lattice + unioned signal obligations).
    winning = None
    collected_hints = [*sem_hints]
    collected_signals = [*sem_signals]

    for rule in payload.get("action_classes", ()):
        if lifecycle_hook not in rule.get("lifecycle_hooks", ()):
            continue
        ops = rule.get("operations", ())
        if ops and operation not in ops:
            continue
        t_rxs = rule.get("tool_regexes", ())
        if t_rxs and (not tool or not any(_glob_regex_match(rx, tool, True) for rx in t_rxs)):
            continue
        c_pats = rule.get("command_patterns", ())
        if c_pats and (not command or not any(_regex_search_fast(pat, command, True) for pat in c_pats)):
            continue
        p_rxs = rule.get("path_regexes", ())
        if p_rxs and not any(
            _matches_any_path(cands, rx) for cands in all_path_cands for rx in p_rxs
        ):
            continue
        r_hosts = rule.get("hosts", ())
        if r_hosts and not any(_match_host_pattern(h, p) for h in hosts for p in r_hosts):
            continue

        collected_signals.extend(_build_signals(rule.get("emit_signals"), rule["rule_id"]))
        if rule.get("hint"):
            collected_hints.append(rule["hint"])

        effect = rule["effect"]
        if effect == "signal":
            continue
        rank = _DECISION_RANK[effect]
        if winning is None or rank > winning[0]:
            winning = (
                rank,
                effect,
                rule["tier"],
                rule["rule_id"],
                bool(rule.get("is_wall", False)),
                rule["rationale"],
            )

    if host_verdict is not None:
        h_dec, h_tier, h_rule, h_reason, h_hint = host_verdict
        if h_hint:
            collected_hints.append(h_hint)
        h_rank = _DECISION_RANK[h_dec]
        if winning is None or h_rank > winning[0]:
            winning = (h_rank, h_dec, h_tier, h_rule, False, h_reason)

    if winning is not None:
        _, decision, tier, rule_id, is_wall, reason = winning
        return _make_verdict(
            decision,
            rule_id,
            reason,
            lifecycle_hook=lifecycle_hook,
            action_tier=tier,
            is_wall=is_wall,
            hints=collected_hints,
            signals=collected_signals,
        )

    default_tier = payload.get("default_tier", "decision_engine")
    default_decision = _TIER_TO_DECISION.get(default_tier, "require_decision")
    return _make_verdict(
        default_decision,
        f"default.{default_tier}",
        f"No explicit rule matched; applied default tier '{default_tier}'.",
        lifecycle_hook=lifecycle_hook,
        action_tier=default_tier,
        is_wall=False,
        hints=collected_hints,
        signals=collected_signals,
    )


def _decode_canonical(raw_event, _payload):
    return raw_event


def _encode_canonical(verdict, _raw_event):
    return json.dumps(verdict, separators=(",", ":"), sort_keys=True)


ADAPTERS = {"": (_decode_canonical, _encode_canonical)}


def register_adapter(flag, decode_fn, encode_fn):
    ADAPTERS[flag] = (decode_fn, encode_fn)
${embeddedAdaptersBlock}

def _build_local_signal_records(verdict, adapter_flag):
    sigs = verdict.get("signals") or ()
    if not sigs:
        return []
    adapter_name = (
        adapter_flag[2:]
        if isinstance(adapter_flag, str) and adapter_flag.startswith("--")
        else (adapter_flag or "canonical")
    )
    records = []
    for sig in sigs:
        if not isinstance(sig, dict):
            continue
        rec = {
            "schema_version": "agentdb.signal-instance.v2",
            "code": sig.get("code") or "coding.hook_feedback",
            "severity": sig.get("severity", "info"),
            "rule_id": sig.get("rule_id") or verdict.get("rule_id") or "",
            "hook_spec_digest": sig.get("hook_spec_digest") or HOOK_SPEC_DIGEST,
            "config_fingerprint": {
                "hook_spec_digest": HOOK_SPEC_DIGEST,
            },
            "adapter": adapter_name,
            "lifecycle_hook": verdict.get("lifecycle_hook", "PreTool"),
            "decision": verdict.get("decision", "deny"),
            "is_wall": bool(verdict.get("is_wall", False)),
            "reason": verdict.get("reason", ""),
            "hint": verdict.get("hint", ""),
            "hints": list(verdict.get("hints") or ()),
            "details": dict(sig.get("details") or {}),
        }
        if sig.get("recoverability") is not None:
            rec["recoverability"] = sig["recoverability"]
        for extra_k in (
            "module_key",
            "constraint_id",
            "enforcement_export_key",
            "validation_query_export_key",
        ):
            if extra_k in sig:
                rec[extra_k] = sig[extra_k]
        records.append(rec)
    return records


def _emit_local_signals(verdict, adapter_flag, signal_log_path=""):
    records = _build_local_signal_records(verdict, adapter_flag)
    if not records:
        return
    lines = "".join(
        json.dumps(rec, separators=(",", ":"), sort_keys=True) + "\\n"
        for rec in records
    )
    log_target = (signal_log_path or _getenv("AGENTDB_HOOK_SIGNAL_LOG")).strip()
    if log_target:
        try:
            import os

            parent = os.path.dirname(os.path.abspath(log_target))
            if parent and not os.path.isdir(parent):
                os.makedirs(parent, exist_ok=True)
            with open(log_target, "a", encoding="utf-8", newline="\\n") as fh:
                fh.write(lines)
        except BaseException:
            pass
    elif adapter_flag:
        try:
            sys.stderr.write(lines)
            sys.stderr.flush()
        except BaseException:
            pass


def _parse_cli(argv):
    adapter_flag = ""
    expect_digest = ""
    expect_script_sha256 = ""
    signal_log_path = ""
    self_check = False
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg == "--self-check":
            self_check = True
            i += 1
        elif arg == "--expect-digest":
            if i + 1 >= len(argv):
                raise ValueError("--expect-digest requires a value")
            expect_digest = argv[i + 1]
            i += 2
        elif arg == "--expect-script-sha256":
            if i + 1 >= len(argv):
                raise ValueError("--expect-script-sha256 requires a value")
            expect_script_sha256 = argv[i + 1]
            i += 2
        elif arg == "--signal-log":
            if i + 1 >= len(argv):
                raise ValueError("--signal-log requires a value")
            signal_log_path = argv[i + 1]
            i += 2
        elif arg in ADAPTERS:
            if adapter_flag:
                raise ValueError("multiple adapter flags specified")
            adapter_flag = arg
            i += 1
        else:
            raise KeyError(arg)
    return adapter_flag, expect_digest, expect_script_sha256, signal_log_path, self_check


def _emit(out_stream, text):
    try:
        out_stream.write(text)
        out_stream.flush()
    except BaseException as exc:
        try:
            sys.stderr.write(f"agentdb hook gate stdout failure ({type(exc).__name__}): blocked\\n")
            sys.stderr.flush()
        finally:
            _sys_os._exit(2)


def main(argv=None):
    real_stdout = sys.stdout
    sys.stdout = sys.stderr
    args = sys.argv[1:] if argv is None else argv
    adapter_flag = ""
    signal_log_path = ""
    encode_fn = _encode_canonical
    raw_event = None
    for idx, tok in enumerate(args):
        if tok in ADAPTERS and not adapter_flag:
            adapter_flag = tok
            encode_fn = ADAPTERS[tok][1]
        elif tok == "--signal-log" and idx + 1 < len(args) and not signal_log_path:
            signal_log_path = args[idx + 1]
    try:
        (
            adapter_flag,
            expect_digest,
            expect_script_sha256,
            signal_log_path,
            self_check,
        ) = _parse_cli(args)
        decode_fn, encode_fn = ADAPTERS[adapter_flag]
        payload = verify_integrity(expect_digest, expect_script_sha256)
        if self_check:
            _emit(
                real_stdout,
                json.dumps(
                    {
                        "ok": True,
                        "schema_version": SCHEMA_VERSION,
                        "spec_id": payload.get("spec_id"),
                        "hook_spec_digest": HOOK_SPEC_DIGEST,
                        "policy_payload_sha256": POLICY_PAYLOAD_SHA256,
                        "adapters": sorted(k for k in ADAPTERS if k),
                    },
                    separators=(",", ":"),
                    sort_keys=True,
                ),
            )
            return 0
        raw_text = sys.stdin.read()
        if not raw_text or not raw_text.strip():
            verdict = _make_verdict(
                "deny",
                "wall.malformed_input",
                "Hook stdin was empty; fail-closed gate denies empty requests.",
                is_wall=True,
                hints=["Pass a valid JSON hook event on stdin."],
            )
        else:
            raw_event = json.loads(raw_text, parse_constant=_reject_json_constant)
            canonical_event = decode_fn(raw_event, payload)
            verdict = evaluate(canonical_event, payload)
    except KeyError as exc:
        verdict = _make_verdict(
            "deny",
            "wall.unknown_adapter",
            f"Unknown hook adapter flag: {exc.args[0]}",
            is_wall=True,
            hints=["Use a registered adapter flag or omit it for canonical JSON mode."],
        )
    except PermissionError as exc:
        if "--self-check" in args:
            _emit(
                real_stdout,
                json.dumps(
                    {
                        "ok": False,
                        "rule_id": "wall.integrity_tampered",
                        "hook_spec_digest": HOOK_SPEC_DIGEST,
                        "reason": str(exc),
                    },
                    separators=(",", ":"),
                    sort_keys=True,
                ),
            )
            return 1
        verdict = _make_verdict(
            "deny",
            "wall.integrity_tampered",
            str(exc),
            is_wall=True,
            hints=["Recompile the hook gate from the authoritative HookSpec and verify its digest."],
        )
    except ValueError as exc:
        detail = str(exc).strip()[:240]
        verdict = _make_verdict(
            "deny",
            "wall.malformed_input",
            f"Malformed hook input ({type(exc).__name__}): {detail}"
            if detail
            else f"Malformed hook input ({type(exc).__name__}).",
            is_wall=True,
            hints=["Ensure stdin contains valid standard JSON matching the native hook schema."],
        )
    except BaseException as exc:
        verdict = _make_verdict(
            "deny",
            "wall.gate_error",
            f"Hook gate failed closed ({type(exc).__name__}).",
            is_wall=True,
            hints=["Inspect the compiled hook gate configuration and recompile if needed."],
        )

    _emit_local_signals(verdict, adapter_flag, signal_log_path)
    _emit(real_stdout, encode_fn(verdict, raw_event))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`;
}

/**
 * Compile a declarative HookSpec into a self-contained, SHA-256 self-verified,
 * stdlib-only Python gate runnable via `python -I -S`.
 */
export function compileHookGate(
  spec: HookSpec,
  options: CompileHookGateOptions = {},
): CompiledHookGate {
  const normalizedSpec = validateHookSpec(spec);
  const hookSpecDigest = sha256Hex(canonicalJson(normalizedSpec));
  const payload = buildCompiledPayload(normalizedSpec, hookSpecDigest);
  const policyPayloadJson = canonicalJson(payload);
  const policyPayloadSha256 = sha256Hex(policyPayloadJson);
  const adapters = collectAdapters(options);
  const pythonSource = renderPythonGateSource(
    hookSpecDigest,
    policyPayloadJson,
    policyPayloadSha256,
    adapters,
  );
  const scriptSha256 = sha256Hex(pythonSource);

  return {
    schemaVersion: HOOK_SPEC_SCHEMA_VERSION,
    specId: normalizedSpec.specId,
    hookSpecDigest,
    policyPayloadJson,
    policyPayloadSha256,
    pythonSource,
    scriptSha256,
    registeredAdapters: adapters.map((a) => a.cliFlag),
    normalizedSpec,
  };
}

/**
 * Precompile a compiled hook gate `.py` file to `.pyc` bytecode using `python -I -S`
 * so repeated invocations avoid source parsing overhead while preserving SHA-256 self-verification.
 */
export function precompilePythonBytecode(
  scriptPath: string,
  bytecodePath: string,
  pythonExecutable = process.platform === 'win32' ? 'python' : 'python3',
): string {
  const result = spawnSync(
    pythonExecutable,
    [
      '-I',
      '-S',
      '-c',
      'import py_compile, sys; py_compile.compile(sys.argv[1], cfile=sys.argv[2], doraise=True, optimize=2)',
      scriptPath,
      bytecodePath,
    ],
    { encoding: 'utf8', windowsHide: true },
  );
  if (result.error) {
    throw new Error(
      `Failed to invoke Python bytecode compiler (${pythonExecutable}): ${result.error.message}`,
    );
  }
  if (result.status !== 0) {
    throw new Error(
      `Python bytecode compilation failed (exit ${result.status ?? 'null'}): ${result.stderr || result.stdout}`,
    );
  }
  const bytes = readFileSync(bytecodePath);
  return sha256Hex(bytes);
}

/**
 * Write a compiled hook gate to disk and optionally precompile `.pyc` bytecode alongside it.
 */
export function writeCompiledHookGate(
  compiled: CompiledHookGate,
  options: WriteCompiledHookGateOptions,
): WrittenHookGate {
  mkdirSync(options.outDir, { recursive: true });
  const rawName = options.fileName ?? 'agentdb_hook_gate.py';
  const safeName = basename(rawName);
  if (!safeName.endsWith('.py')) {
    throw new Error(`Hook gate fileName must end with .py (received ${JSON.stringify(rawName)})`);
  }
  const scriptPath = join(options.outDir, safeName);
  writeFileSync(scriptPath, compiled.pythonSource, { encoding: 'utf8', mode: 0o755 });

  let bytecodePath: string | undefined;
  let bytecodeSha256: string | undefined;
  if (options.precompileBytecode !== false) {
    const stem = parse(safeName).name;
    bytecodePath = join(options.outDir, `${stem}.pyc`);
    bytecodeSha256 = precompilePythonBytecode(scriptPath, bytecodePath, options.pythonExecutable);
  }

  return {
    scriptPath,
    ...(bytecodePath !== undefined ? { bytecodePath } : {}),
    hookSpecDigest: compiled.hookSpecDigest,
    scriptSha256: compiled.scriptSha256,
    ...(bytecodeSha256 !== undefined ? { bytecodeSha256 } : {}),
    policyPayloadSha256: compiled.policyPayloadSha256,
  };
}
