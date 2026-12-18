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
import json
import re
import sys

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
_PATH_FLAGS = re.IGNORECASE if _IS_WIN else 0
_HEX_CHARS = frozenset("0123456789abcdef")
_RX_CACHE = {}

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
        compiled = re.compile(pattern, flags)
        _RX_CACHE[key] = compiled
    return compiled


_GIT_PROGRAM_PAT = r"(?:^|/)\\.git(?:/worktrees/[^/]+)?/(?:hooks(?:/|$)|config$|config\\.worktree$)"
_PCT_PAT = r"%([0-9a-fA-F]{2})"
_URL_HOST_PAT = (
    r"(?i)\\b(?:https?|wss?|ftp)://(?:[^/@\\s]+@)?(\\[[0-9a-f:]+\\]|[a-z0-9._-]+)(?::\\d+)?"
)
_SSH_HOST_PAT = r"(?i)\\b(?:ssh|scp|sftp|rsync)\\b[^;|&]*?\\b[a-z0-9._-]+@([a-z0-9._-]+)"
_SQL_BLOCK_COMMENT_PAT = r"/\\*.*?\\*/"
_SQL_LINE_COMMENT_PAT = r"--[^\\r\\n]*"
_WRITE_CMD_PAT = (
    r"(?i)(?:>>?|\\b(?:rm|mv|cp|tee|touch|chmod|chown|truncate|dd|install|sed\\s+-i|perl\\s+-i|"
    r"set-content|add-content|out-file|remove-item|move-item|copy-item|new-item|rename-item)\\b)"
)
_TOKEN_SPLIT_PAT = r"""\\s+|(?=[;|&])|(?<=[;|&])"""
_REDIRECT_PREFIX_PAT = r"^(?:\\d*>>?|&>>?)"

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


def _matches_any_path(candidates, regex_str):
    rx = _rx(regex_str, _PATH_FLAGS)
    for c in candidates:
        if rx.match(c):
            return True
    return False


def _match_host_pattern(host, pattern):
    h = host.strip().lower().rstrip(".")
    p = pattern.strip().lower().rstrip(".")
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


def _extract_command_paths(command):
    out = []
    if not command:
        return out
    has_meta = ";" in command or "|" in command or "&" in command
    tokens = _rx(_TOKEN_SPLIT_PAT).split(command) if has_meta else command.split()
    redir_rx = _rx(_REDIRECT_PREFIX_PAT) if ">" in command else None
    for raw_tok in tokens:
        candidates = [raw_tok]
        if ">" in raw_tok and not raw_tok.startswith(">"):
            after = raw_tok.rsplit(">", 1)[-1]
            if after:
                candidates.append(after)
        for item in candidates:
            s = item.strip()
            if redir_rx is not None and ">" in s:
                s = redir_rx.sub("", s)
            tok = s.strip('"').strip("'")
            if not tok or tok.startswith("-"):
                continue
            if "://" in tok:
                if tok.lower().startswith("file:"):
                    out.append(tok)
                continue
            if "/" in tok or "\\\\" in tok or tok.startswith(".") or tok.endswith((".py", ".ts", ".json", ".sql", ".env")):
                out.append(tok)
    return out


def _extract_hosts(event, texts):
    hosts = []
    seen = set()

    def add_host(raw):
        if not isinstance(raw, str):
            return
        h = raw.strip().lower().strip("[]").rstrip(".")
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
    return hosts


def _strip_sql_comments(text):
    if "/*" not in text and "--" not in text:
        return text
    no_block = _rx(_SQL_BLOCK_COMMENT_PAT, re.DOTALL).sub(" ", text) if "/*" in text else text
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
                rx = re.compile(pat, re.IGNORECASE)
                if any(rx.search(t) for t in sql_texts):
                    matched = True
                    break
        if not matched and command:
            for pat in sc.get("command_patterns", ()):
                if re.search(pat, command, re.IGNORECASE):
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

    hosts = _extract_hosts(event, extra_texts)
    operation = _infer_operation(event, tool_low, command, sql_text, raw_paths, hosts)

    is_write_op = operation == "write"
    cmd_paths = _extract_command_paths(command)
    cmd_is_write = bool(cmd_paths and command and _rx(_WRITE_CMD_PAT).search(command))

    all_path_cands = []
    write_path_cands = []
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
        cands = _path_candidates(raw, cwd)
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
            if cmd_is_write:
                write_path_cands.append(cands)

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
    if payload.get("protect_git_hooks_and_config", True) and write_path_cands:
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
            if re.match(rule["regex"], tool, re.IGNORECASE):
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
    for rule in payload.get("blocked_sql_patterns", ()):
        flags = re.IGNORECASE if rule.get("case_insensitive", True) else 0
        rx = re.compile(rule["pattern"], flags)
        if any(rx.search(text) for text in sql_texts):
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
                    re.match(rx, tool, re.IGNORECASE) for rx in rule.get("compiled_regexes", ())
                )
        elif kind == "host":
            for h in hosts:
                if any(_match_host_pattern(h, p) for p in rule.get("normalized_hosts", ())):
                    matched = True
                    break
        elif kind == "sql_dml":
            for pat in rule.get("compiled_regexes", ()):
                rx = re.compile(pat, re.IGNORECASE)
                if any(rx.search(t) for t in sql_texts):
                    matched = True
                    break
        else:
            for pat in rule.get("compiled_regexes", ()):
                rx = re.compile(pat, re.IGNORECASE)
                if (command and rx.search(command)) or any(rx.search(t) for t in extra_texts):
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
        if t_rxs and (not tool or not any(re.match(rx, tool, re.IGNORECASE) for rx in t_rxs)):
            continue
        c_pats = rule.get("command_patterns", ())
        if c_pats and (not command or not any(re.search(pat, command, re.IGNORECASE) for pat in c_pats)):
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
