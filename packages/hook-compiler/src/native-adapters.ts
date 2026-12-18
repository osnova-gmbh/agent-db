import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  createAdapterRegistry,
  HookAdapterRegistry,
  type AdapterEmitOptions,
  type EmittedAdapterArtifact,
  type HookAdapterEmitter,
} from './adapters.js';
import {
  compileHookGate,
  writeCompiledHookGate,
  type CompileHookGateOptions,
  type CompiledHookGate,
  type WriteCompiledHookGateOptions,
  type WrittenHookGate,
} from './compiler.js';
import type { HookSpec, LifecycleHook } from './schema.js';

export const NATIVE_ADAPTER_TARGETS = ['codex', 'claude', 'agy', 'pi'] as const;
export type NativeAdapterTarget = (typeof NATIVE_ADAPTER_TARGETS)[number];

function resolveHookTimeoutSeconds(
  compiled: CompiledHookGate,
  hook: LifecycleHook,
  overrideSeconds?: number,
): number {
  if (overrideSeconds !== undefined && Number.isFinite(overrideSeconds) && overrideSeconds > 0) {
    return Math.max(1, Math.ceil(overrideSeconds));
  }
  const binding = compiled.normalizedSpec.lifecycleHooks.find((item) => item.hook === hook);
  const timeoutMs = binding?.timeoutMs ?? 5_000;
  return Math.max(1, Math.ceil(timeoutMs / 1000));
}

function isLifecycleHookEnabled(compiled: CompiledHookGate, hook: LifecycleHook): boolean {
  const binding = compiled.normalizedSpec.lifecycleHooks.find((item) => item.hook === hook);
  return binding !== undefined && binding.enabled;
}

function buildGateCommand(
  compiled: CompiledHookGate,
  cliFlag: string,
  options: AdapterEmitOptions,
): { readonly pythonExecutable: string; readonly args: readonly string[] } {
  const pythonExecutable =
    options.pythonExecutable ?? (options.platform === 'win32' ? 'python' : 'python3');
  const args: string[] = ['-I', '-S', options.gatePath, cliFlag];
  if (options.pinDigest !== false) {
    args.push('--expect-digest', compiled.hookSpecDigest);
  }
  if (options.expectScriptSha256) {
    args.push('--expect-script-sha256', options.expectScriptSha256);
  }
  if (options.signalLogPath) {
    args.push('--signal-log', options.signalLogPath);
  }
  if (options.extraArgs && options.extraArgs.length > 0) {
    args.push(...options.extraArgs);
  }
  return { pythonExecutable, args };
}

function quoteCommandArg(arg: string, platform: 'posix' | 'win32' = 'posix'): string {
  if (platform === 'win32') {
    if (/^[A-Za-z0-9_./:\\@=-]+$/.test(arg)) {
      return arg;
    }
    return `"${arg.replaceAll('"', '\\"')}"`;
  }
  if (/^[A-Za-z0-9_./:@=-]+$/.test(arg)) {
    return arg;
  }
  return `"${arg.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

function formatCommandLine(
  pythonExecutable: string,
  args: readonly string[],
  platform: 'posix' | 'win32' = 'posix',
  prefixPowerShellCall = false,
): string {
  const tokens = [
    quoteCommandArg(pythonExecutable, platform),
    ...args.map((arg) => quoteCommandArg(arg, platform)),
  ];
  const line = tokens.join(' ');
  return platform === 'win32' && prefixPowerShellCall ? `& ${line}` : line;
}

const CODEX_PYTHON_ADAPTER = `
_CODEX_SHELL_TOOLS = frozenset({
    "bash",
    "shell",
    "local_shell",
    "shell_command",
    "exec_command",
    "unified_exec",
    "powershell",
})
_CODEX_WRITE_TOOLS = frozenset({
    "apply_patch",
    "edit",
    "write",
    "multiedit",
    "write_file",
    "edit_file",
    "create_file",
    "delete_file",
})
_CODEX_READ_TOOLS = frozenset({"read", "read_file", "grep", "find", "ls", "view_file"})
_CODEX_SQL_TOOLS = frozenset({"sql", "psql", "query", "execute_sql", "db_query"})
_CODEX_NETWORK_TOOLS = frozenset({"fetch", "web_fetch", "http", "curl", "wget"})
_CODEX_PATCH_FILE_PAT = (
    r"(?m)^\\*\\*\\* (?:Add File|Update File|Delete File|Move to):[ \\t]*(.+?)[ \\t]*$"
)


def _decode_codex(raw_event, _payload):
    if not isinstance(raw_event, dict):
        raise ValueError("Codex hook event must be a JSON object")
    raw_hook = raw_event.get("hook_event_name") or raw_event.get("hookEventName") or "PreToolUse"
    if not isinstance(raw_hook, str):
        raise ValueError("Codex hook_event_name must be a string")
    lifecycle_hook = {
        "PreToolUse": "PreTool",
        "PostToolUse": "PostTool",
    }.get(raw_hook, raw_hook)
    name = raw_event.get("tool_name")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Codex hook event requires a non-empty string tool_name")
    name = name.strip()
    low = name.lower()
    data = raw_event.get("tool_input")
    if not isinstance(data, dict):
        raise ValueError("Codex tool_input must be a JSON object")
    cwd = raw_event.get("cwd", "")
    if cwd is not None and not isinstance(cwd, str):
        raise ValueError("Codex cwd must be a string")
    cwd = cwd or ""
    combined_input = dict(data)
    if "tool_response" in raw_event:
        combined_input["tool_response"] = raw_event["tool_response"]

    if low in _CODEX_SHELL_TOOLS:
        command = data.get("command") if "command" in data else data.get("cmd")
        if isinstance(command, list):
            if not all(isinstance(part, str) for part in command):
                raise ValueError("Codex shell command array elements must be strings")
            command = " ".join(command)
        if not isinstance(command, str):
            raise ValueError(f"Codex shell tool '{name}' requires a string command")
        where = data.get("workdir") or data.get("cwd")
        eff_cwd = where if isinstance(where, str) and where.strip() else cwd
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": "Bash",
            "operation": "execute",
            "command": command,
            "cwd": eff_cwd,
            "input": combined_input,
        }

    if low in _CODEX_WRITE_TOOLS:
        paths = []
        for patch_key in ("command", "input", "patch"):
            patch_val = data.get(patch_key)
            if isinstance(patch_val, str) and "*** " in patch_val:
                paths.extend(m.group(1) for m in _rx(_CODEX_PATCH_FILE_PAT).finditer(patch_val))
        raw_paths = data.get("paths")
        if isinstance(raw_paths, list):
            for item in raw_paths:
                if isinstance(item, str) and item.strip():
                    paths.append(item)
        for key in ("file_path", "path", "target_file"):
            val = data.get(key)
            if isinstance(val, str) and val.strip():
                paths.append(val)
        if not paths:
            raise ValueError(f"Codex write tool '{name}' must name at least one target file path")
        canonical_tool = (
            "Write" if low in ("apply_patch", "write", "write_file", "create_file") else "Edit"
        )
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": canonical_tool,
            "operation": "write",
            "paths": paths,
            "cwd": cwd,
            "input": combined_input,
        }

    if low in _CODEX_READ_TOOLS:
        paths = []
        raw_paths = data.get("paths")
        if isinstance(raw_paths, list):
            paths.extend(item for item in raw_paths if isinstance(item, str) and item.strip())
        for key in ("file_path", "path"):
            val = data.get(key)
            if isinstance(val, str) and val.strip():
                paths.append(val)
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "read",
            "paths": paths,
            "cwd": cwd,
            "input": combined_input,
        }

    if low in _CODEX_SQL_TOOLS:
        sql_val = data.get("sql") if isinstance(data.get("sql"), str) else data.get("query", "")
        if not isinstance(sql_val, str):
            raise ValueError("Codex SQL payload must be a string")
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "sql",
            "sql": sql_val,
            "cwd": cwd,
            "input": combined_input,
        }

    if low in _CODEX_NETWORK_TOOLS:
        url_val = data.get("url") or data.get("uri") or ""
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "network",
            "url": url_val if isinstance(url_val, str) else "",
            "cwd": cwd,
            "input": combined_input,
        }

    return {
        "lifecycle_hook": lifecycle_hook,
        "tool": name,
        "cwd": cwd,
        "input": combined_input,
    }


def _encode_codex(verdict, raw_event):
    if verdict.get("allow") is True:
        return ""
    raw_hook = (
        raw_event.get("hook_event_name") or raw_event.get("hookEventName")
        if isinstance(raw_event, dict)
        else None
    )
    event_name = (
        "PostToolUse"
        if verdict.get("lifecycle_hook") == "PostTool" or raw_hook == "PostToolUse"
        else "PreToolUse"
    )
    return json.dumps(
        {
            "hookSpecificOutput": {
                "hookEventName": event_name,
                "permissionDecision": "deny",
                "permissionDecisionReason": _format_adapter_reason(verdict),
            }
        },
        separators=(",", ":"),
        sort_keys=True,
    )
`;

const CLAUDE_PYTHON_ADAPTER = `
_CLAUDE_SHELL_TOOLS = frozenset({"bash", "powershell"})
_CLAUDE_WRITE_TOOLS = frozenset({"write", "edit", "multiedit", "notebookedit"})
_CLAUDE_READ_TOOLS = frozenset({"read", "glob", "grep", "ls"})
_CLAUDE_SQL_TOOLS = frozenset({"sql", "psql", "query", "execute_sql", "db_query"})
_CLAUDE_NETWORK_TOOLS = frozenset({"webfetch", "websearch", "fetch"})


def _decode_claude(raw_event, _payload):
    if not isinstance(raw_event, dict):
        raise ValueError("Claude Code hook event must be a JSON object")
    raw_hook = raw_event.get("hook_event_name") or raw_event.get("hookEventName") or "PreToolUse"
    if not isinstance(raw_hook, str):
        raise ValueError("Claude Code hook_event_name must be a string")
    lifecycle_hook = {
        "PreToolUse": "PreTool",
        "PostToolUse": "PostTool",
    }.get(raw_hook, raw_hook)
    name = raw_event.get("tool_name")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Claude Code hook event requires a non-empty string tool_name")
    name = name.strip()
    low = name.lower()
    data = raw_event.get("tool_input")
    if not isinstance(data, dict):
        raise ValueError("Claude Code tool_input must be a JSON object")
    cwd = raw_event.get("cwd", "")
    if cwd is not None and not isinstance(cwd, str):
        raise ValueError("Claude Code cwd must be a string")
    cwd = cwd or ""
    combined_input = dict(data)
    if "tool_response" in raw_event:
        combined_input["tool_response"] = raw_event["tool_response"]

    if low in _CLAUDE_SHELL_TOOLS:
        command = data.get("command")
        if not isinstance(command, str):
            raise ValueError(f"Claude Code shell tool '{name}' requires a string command")
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "execute",
            "command": command,
            "cwd": cwd,
            "input": combined_input,
        }

    if low in _CLAUDE_WRITE_TOOLS:
        paths = []
        raw_paths = data.get("paths")
        if isinstance(raw_paths, list):
            paths.extend(item for item in raw_paths if isinstance(item, str) and item.strip())
        for key in ("notebook_path", "file_path", "path"):
            val = data.get(key)
            if isinstance(val, str) and val.strip():
                paths.append(val)
        if not paths:
            raise ValueError(f"Claude Code write tool '{name}' requires a file_path or notebook_path")
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "write",
            "paths": paths,
            "cwd": cwd,
            "input": combined_input,
        }

    if low in _CLAUDE_READ_TOOLS:
        paths = []
        raw_paths = data.get("paths")
        if isinstance(raw_paths, list):
            paths.extend(item for item in raw_paths if isinstance(item, str) and item.strip())
        for key in ("file_path", "path"):
            val = data.get(key)
            if isinstance(val, str) and val.strip():
                paths.append(val)
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "read",
            "paths": paths,
            "cwd": cwd,
            "input": combined_input,
        }

    if low in _CLAUDE_SQL_TOOLS:
        sql_val = data.get("sql") if isinstance(data.get("sql"), str) else data.get("query", "")
        if not isinstance(sql_val, str):
            raise ValueError("Claude Code SQL payload must be a string")
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "sql",
            "sql": sql_val,
            "cwd": cwd,
            "input": combined_input,
        }

    if low in _CLAUDE_NETWORK_TOOLS:
        url_val = data.get("url") or ""
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "network",
            "url": url_val if isinstance(url_val, str) else "",
            "cwd": cwd,
            "input": combined_input,
        }

    return {
        "lifecycle_hook": lifecycle_hook,
        "tool": name,
        "cwd": cwd,
        "input": combined_input,
    }


def _encode_claude(verdict, raw_event):
    raw_hook = (
        raw_event.get("hook_event_name") or raw_event.get("hookEventName")
        if isinstance(raw_event, dict)
        else None
    )
    event_name = (
        "PostToolUse"
        if verdict.get("lifecycle_hook") == "PostTool" or raw_hook == "PostToolUse"
        else "PreToolUse"
    )
    reason = _format_adapter_reason(verdict)
    hints_text = " ".join(
        h for h in (verdict.get("hints") or ()) if isinstance(h, str) and h.strip()
    )
    if event_name == "PostToolUse":
        hook_out = {"hookEventName": "PostToolUse"}
        if hints_text:
            hook_out["additionalContext"] = hints_text
        if verdict.get("allow") is True:
            return json.dumps(
                {"hookSpecificOutput": hook_out},
                separators=(",", ":"),
                sort_keys=True,
            )
        hook_out["additionalContext"] = hints_text or reason
        return json.dumps(
            {
                "decision": "block",
                "reason": reason,
                "hookSpecificOutput": hook_out,
            },
            separators=(",", ":"),
            sort_keys=True,
        )

    decision = verdict.get("decision")
    if decision == "allow":
        perm = "allow"
    elif decision in ("require_decision", "require_review"):
        perm = "ask"
    else:
        perm = "deny"
    hook_out = {
        "hookEventName": "PreToolUse",
        "permissionDecision": perm,
        "permissionDecisionReason": reason,
    }
    if hints_text:
        hook_out["additionalContext"] = hints_text
    return json.dumps(
        {"hookSpecificOutput": hook_out},
        separators=(",", ":"),
        sort_keys=True,
    )
`;

const AGY_PYTHON_ADAPTER = `
_AGY_SHELL_TOOLS = frozenset({"run_command", "send_command_input"})
_AGY_WRITE_TOOLS = frozenset({
    "write_to_file",
    "write_file",
    "edit_file",
    "replace_file_content",
    "multi_replace_file_content",
    "sed_file",
    "notebook_edit",
    "delete_file",
    "create_file",
    "move_file",
    "rename_file",
})
_AGY_READ_TOOLS = frozenset({
    "view_file",
    "read_file",
    "list_dir",
    "find_by_name",
    "grep_search",
    "view_file_outline",
    "view_code_item",
})
_AGY_NETWORK_TOOLS = frozenset({"read_url_content", "open_browser_url", "search_web"})
_AGY_PATH_SUFFIXES = ("path", "paths", "file", "files", "uri", "uris", "directory", "dir")
_AGY_INPUT_ARGS = ("Input", "Text", "Content", "Command", "CommandLine", "Keys")


def _agy_extract_paths(args):
    out = []
    for key, value in args.items():
        low_key = str(key).lower()
        if not low_key.endswith(_AGY_PATH_SUFFIXES):
            continue
        items = value if isinstance(value, list) else [value]
        for item in items:
            if isinstance(item, str) and item.strip():
                out.append(item)
    return out


def _decode_agy(raw_event, _payload):
    if not isinstance(raw_event, dict):
        raise ValueError("Antigravity hook input must be a JSON object")
    tc = raw_event.get("toolCall")
    if not isinstance(tc, dict):
        raise ValueError("Antigravity hook input requires a toolCall object")
    name = tc.get("name")
    args = tc.get("args")
    cwd = raw_event.get("cwd", "")
    if (
        not isinstance(name, str)
        or not name.strip()
        or not isinstance(args, dict)
        or not isinstance(cwd, str)
    ):
        raise ValueError(
            "Antigravity requires nonempty string toolCall.name, object toolCall.args, and string cwd"
        )
    name = name.strip()
    raw_hook = raw_event.get("hookEventName") or raw_event.get("hook_event_name") or "PreToolUse"
    if not isinstance(raw_hook, str):
        raise ValueError("Antigravity hookEventName must be a string")
    lifecycle_hook = {
        "PreToolUse": "PreTool",
        "PostToolUse": "PostTool",
    }.get(raw_hook, raw_hook)

    if name in _AGY_SHELL_TOOLS:
        if name == "run_command":
            command = args.get("CommandLine")
        else:
            key = next((k for k in _AGY_INPUT_ARGS if isinstance(args.get(k), str)), "")
            command = args.get(key) if key else None
        if not isinstance(command, str):
            raise ValueError(f"Antigravity shell tool '{name}' requires a string command argument")
        eff_cwd = args.get("Cwd") if isinstance(args.get("Cwd"), str) and args.get("Cwd") else cwd
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": "Bash",
            "operation": "execute",
            "command": command,
            "cwd": eff_cwd,
            "input": args,
        }

    if name in _AGY_WRITE_TOOLS:
        paths = _agy_extract_paths(args)
        if not paths:
            raise ValueError(
                f"Antigravity write tool '{name}' must provide a path argument (e.g. Path or TargetFile)"
            )
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "write",
            "paths": paths,
            "cwd": cwd,
            "input": args,
        }

    if name in _AGY_READ_TOOLS:
        paths = _agy_extract_paths(args)
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "read",
            "paths": paths,
            "cwd": cwd,
            "input": args,
        }

    if name in _AGY_NETWORK_TOOLS:
        url_val = args.get("Url") or args.get("url") or args.get("Uri") or args.get("uri") or ""
        return {
            "lifecycle_hook": lifecycle_hook,
            "tool": name,
            "operation": "network",
            "url": url_val if isinstance(url_val, str) else "",
            "cwd": cwd,
            "input": args,
        }

    return {
        "lifecycle_hook": lifecycle_hook,
        "tool": name,
        "cwd": cwd,
        "input": args,
    }


def _encode_agy(verdict, _raw_event):
    if verdict.get("allow") is True:
        return json.dumps({"decision": "auto_approve"}, separators=(",", ":"), sort_keys=True)
    return json.dumps(
        {
            "decision": "deny",
            "reason": _format_adapter_reason(verdict),
        },
        separators=(",", ":"),
        sort_keys=True,
    )
`;

const PI_PYTHON_ADAPTER = `
_PI_RESERVED_TOOLS = frozenset({"pass", "ask", "deny"})
_PI_SHELL_TOOLS = frozenset({"bash", "shell", "powershell"})
_PI_WRITE_TOOLS = frozenset({"write", "edit", "multiedit", "delete", "write_file", "edit_file"})
_PI_READ_TOOLS = frozenset({"read", "grep", "find", "ls", "read_file"})
_PI_SQL_TOOLS = frozenset({"sql", "psql", "query", "execute_sql", "db_query"})


def _decode_pi(raw_event, _payload):
    if not isinstance(raw_event, dict):
        raise ValueError("Pi gate input must be a JSON object")
    name = raw_event.get("tool")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Pi gate input requires a non-empty string 'tool'")
    name = name.strip()
    low = name.lower()
    if low in _PI_RESERVED_TOOLS:
        raise ValueError(f"Reserved internal tool name '{name}' is not a valid Pi tool")
    data = raw_event.get("input")
    if data is None:
        data = {}
    elif not isinstance(data, dict):
        raise ValueError("Pi gate 'input' must be a JSON object")
    cwd = raw_event.get("cwd", "")
    if cwd is not None and not isinstance(cwd, str):
        raise ValueError("Pi gate 'cwd' must be a string")
    cwd = cwd or ""
    raw_hook = raw_event.get("lifecycle_hook") or "PreTool"
    if not isinstance(raw_hook, str):
        raise ValueError("Pi gate 'lifecycle_hook' must be a string")

    if low in _PI_SHELL_TOOLS:
        command = data.get("command")
        if not isinstance(command, str):
            raise ValueError(f"Pi shell tool '{name}' requires a string 'command'")
        return {
            "lifecycle_hook": raw_hook,
            "tool": "Bash",
            "operation": "execute",
            "command": command,
            "cwd": cwd,
            "input": data,
        }

    if low in _PI_WRITE_TOOLS:
        paths = []
        raw_paths = data.get("paths")
        if isinstance(raw_paths, list):
            paths.extend(item for item in raw_paths if isinstance(item, str) and item.strip())
        for key in ("file_path", "path"):
            val = data.get(key)
            if isinstance(val, str) and val.strip():
                paths.append(val)
        if not paths:
            raise ValueError(f"Pi write tool '{name}' requires 'path', 'file_path', or 'paths'")
        canonical_tool = "Write" if low in ("write", "write_file") else "Edit"
        return {
            "lifecycle_hook": raw_hook,
            "tool": canonical_tool,
            "operation": "write",
            "paths": paths,
            "cwd": cwd,
            "input": data,
        }

    if low in _PI_READ_TOOLS:
        paths = []
        raw_paths = data.get("paths")
        if isinstance(raw_paths, list):
            paths.extend(item for item in raw_paths if isinstance(item, str) and item.strip())
        for key in ("file_path", "path"):
            val = data.get(key)
            if isinstance(val, str) and val.strip():
                paths.append(val)
        return {
            "lifecycle_hook": raw_hook,
            "tool": low,
            "operation": "read",
            "paths": paths,
            "cwd": cwd,
            "input": data,
        }

    if low in _PI_SQL_TOOLS:
        sql_val = data.get("sql") if isinstance(data.get("sql"), str) else data.get("query", "")
        if not isinstance(sql_val, str):
            raise ValueError("Pi SQL tool requires a string 'sql' or 'query'")
        return {
            "lifecycle_hook": raw_hook,
            "tool": low,
            "operation": "sql",
            "sql": sql_val,
            "cwd": cwd,
            "input": data,
        }

    return {
        "lifecycle_hook": raw_hook,
        "tool": name,
        "cwd": cwd,
        "input": data,
    }


def _encode_pi(verdict, _raw_event):
    if verdict.get("allow") is True:
        return json.dumps(
            {
                "block": False,
                "decision": verdict.get("decision", "allow"),
                "rule_id": verdict.get("rule_id", ""),
                "hook_spec_digest": verdict.get("hook_spec_digest", HOOK_SPEC_DIGEST),
                "hints": list(verdict.get("hints") or ()),
                "signals": list(verdict.get("signals") or ()),
            },
            separators=(",", ":"),
            sort_keys=True,
        )
    out = {
        "block": True,
        "decision": verdict.get("decision", "deny"),
        "rule_id": verdict.get("rule_id", ""),
        "hook_spec_digest": verdict.get("hook_spec_digest", HOOK_SPEC_DIGEST),
        "is_wall": bool(verdict.get("is_wall", False)),
        "reason": _format_adapter_reason(verdict),
        "hint": verdict.get("hint", ""),
        "hints": list(verdict.get("hints") or ()),
        "signals": list(verdict.get("signals") or ()),
    }
    if verdict.get("is_wall"):
        out["terminate"] = True
    return json.dumps(out, separators=(",", ":"), sort_keys=True)
`;

/**
 * Emit Codex hook configuration JSON (`.codex/hooks.json`) and TOML snippet (`.codex/config.hooks.toml`).
 */
export function emitCodexHookArtifacts(
  compiled: CompiledHookGate,
  options: AdapterEmitOptions,
): readonly EmittedAdapterArtifact[] {
  const { pythonExecutable, args } = buildGateCommand(compiled, '--codex', options);
  const platform = options.platform ?? 'posix';
  const command = formatCommandLine(pythonExecutable, args, platform, true);
  const preTimeout = resolveHookTimeoutSeconds(compiled, 'PreTool', options.timeoutSeconds);
  const includePost =
    options.includePostToolUse !== false && isLifecycleHookEnabled(compiled, 'PostTool');
  const postTimeout = resolveHookTimeoutSeconds(compiled, 'PostTool', options.timeoutSeconds);

  const hooksJson: Record<string, unknown> = {
    schemaVersion: compiled.schemaVersion,
    specId: compiled.specId,
    hookSpecDigest: compiled.hookSpecDigest,
    features: { hooks: true },
    hooks: {
      PreToolUse: [
        {
          matcher: '*',
          hooks: [
            {
              type: 'command',
              command,
              timeout: preTimeout,
            },
          ],
        },
      ],
      ...(includePost
        ? {
            PostToolUse: [
              {
                matcher: '*',
                hooks: [
                  {
                    type: 'command',
                    command,
                    timeout: postTimeout,
                  },
                ],
              },
            ],
          }
        : {}),
    },
  };

  const tomlLines = [
    `# Generated by @agentdb/hook-compiler (hook_spec_digest=${compiled.hookSpecDigest})`,
    '[features]',
    'hooks = true',
    '',
    '[[hooks.PreToolUse]]',
    'matcher = "*"',
    '[[hooks.PreToolUse.hooks]]',
    'type = "command"',
    `command = ${JSON.stringify(command)}`,
    `timeout = ${preTimeout}`,
  ];
  if (includePost) {
    tomlLines.push(
      '',
      '[[hooks.PostToolUse]]',
      'matcher = "*"',
      '[[hooks.PostToolUse.hooks]]',
      'type = "command"',
      `command = ${JSON.stringify(command)}`,
      `timeout = ${postTimeout}`,
    );
  }

  return [
    {
      relativePath: '.codex/hooks.json',
      content: `${JSON.stringify(hooksJson, null, 2)}\n`,
    },
    {
      relativePath: '.codex/config.hooks.toml',
      content: `${tomlLines.join('\n')}\n`,
    },
  ];
}

/**
 * Emit Claude Code `.claude/settings.json` with `PreToolUse` / `PostToolUse` hooks and `onFailure: "block"`.
 */
export function emitClaudeHookArtifacts(
  compiled: CompiledHookGate,
  options: AdapterEmitOptions,
): readonly EmittedAdapterArtifact[] {
  const { pythonExecutable, args } = buildGateCommand(compiled, '--claude', options);
  const preTimeout = resolveHookTimeoutSeconds(compiled, 'PreTool', options.timeoutSeconds);
  const includePost =
    options.includePostToolUse !== false && isLifecycleHookEnabled(compiled, 'PostTool');
  const postTimeout = resolveHookTimeoutSeconds(compiled, 'PostTool', options.timeoutSeconds);

  const makeEntry = (timeout: number) => ({
    matcher: '.*',
    hooks: [
      {
        type: 'command',
        command: pythonExecutable,
        args: [...args],
        timeout,
        onFailure: 'block',
      },
    ],
  });

  const settings = {
    hooks: {
      PreToolUse: [makeEntry(preTimeout)],
      ...(includePost ? { PostToolUse: [makeEntry(postTimeout)] } : {}),
    },
  };

  return [
    {
      relativePath: '.claude/settings.json',
      content: `${JSON.stringify(settings, null, 2)}\n`,
    },
  ];
}

/**
 * Emit Antigravity `.agents/hooks.json` wired to `--agy` with fail-closed `deny` semantics.
 */
export function emitAgyHookArtifacts(
  compiled: CompiledHookGate,
  options: AdapterEmitOptions,
): readonly EmittedAdapterArtifact[] {
  const { pythonExecutable, args } = buildGateCommand(compiled, '--agy', options);
  const platform = options.platform ?? 'posix';
  const command = formatCommandLine(pythonExecutable, args, platform, false);
  const preTimeout = resolveHookTimeoutSeconds(compiled, 'PreTool', options.timeoutSeconds);
  const includePost =
    options.includePostToolUse !== false && isLifecycleHookEnabled(compiled, 'PostTool');
  const postTimeout = resolveHookTimeoutSeconds(compiled, 'PostTool', options.timeoutSeconds);

  const hooksJson = {
    agentdb: {
      PreToolUse: [
        {
          matcher: '*',
          hooks: [
            {
              type: 'command',
              command,
              timeout: preTimeout,
            },
          ],
        },
      ],
      ...(includePost
        ? {
            PostToolUse: [
              {
                matcher: '*',
                hooks: [
                  {
                    type: 'command',
                    command,
                    timeout: postTimeout,
                  },
                ],
              },
            ],
          }
        : {}),
    },
  };

  return [
    {
      relativePath: '.agents/hooks.json',
      content: `${JSON.stringify(hooksJson, null, 2)}\n`,
    },
  ];
}

/**
 * Emit Pi gate extension (`.pi/agentdb-gate.ts`) and launcher config (`.pi/agentdb-gate.json`).
 */
export function emitPiHookArtifacts(
  compiled: CompiledHookGate,
  options: AdapterEmitOptions,
): readonly EmittedAdapterArtifact[] {
  const { pythonExecutable, args } = buildGateCommand(compiled, '--pi', options);
  const timeoutMs = resolveHookTimeoutSeconds(compiled, 'PreTool', options.timeoutSeconds) * 1000;
  const argv = [pythonExecutable, ...args];

  const gateConfig = {
    schemaVersion: compiled.schemaVersion,
    specId: compiled.specId,
    hookSpecDigest: compiled.hookSpecDigest,
    ...(options.expectScriptSha256 ? { expectScriptSha256: options.expectScriptSha256 } : {}),
    ...(options.signalLogPath ? { signalLogPath: options.signalLogPath } : {}),
    timeoutMs,
    argv,
  };

  const extensionSource = `// Generated by @agentdb/hook-compiler (hook_spec_digest=${compiled.hookSpecDigest})
// Fail-closed Pi tool_call gate extension compatible with Pi's gate contract.
import { spawn } from 'node:child_process';

const DEFAULT_GATE_ARGV: readonly string[] = ${JSON.stringify(argv)};
const DEFAULT_TIMEOUT_MS = ${timeoutMs};
const FAILED_REASON =
  'AgentDB hook gate failed closed; use AgentDB HTTP control-plane APIs (/v1/governance/*) or inspect the compiled gate.';

interface PiGateResult {
  readonly block?: boolean;
  readonly reason?: string;
  readonly terminate?: boolean;
}

function resolveGateArgv(): readonly string[] {
  const raw = process.env['AGENTDB_PI_GATE'] || process.env['PI_GATE_CONFIG'];
  if (!raw) {
    return DEFAULT_GATE_ARGV;
  }
  try {
    const parsed = JSON.parse(raw) as { argv?: unknown };
    if (Array.isArray(parsed.argv) && parsed.argv.length > 0 && parsed.argv.every((v) => typeof v === 'string')) {
      return parsed.argv as string[];
    }
  } catch {
    return [];
  }
  return [];
}

function runGate(argv: readonly string[], call: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve) => {
    if (argv.length === 0) {
      resolve('');
      return;
    }
    let out = '';
    let settled = false;
    const finish = (text: string) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(text);
      }
    };
    const child = spawn(argv[0]!, argv.slice(1), {
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      child.kill();
      finish('');
    }, DEFAULT_TIMEOUT_MS);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      out += chunk;
    });
    child.on('error', () => finish(''));
    child.on('close', () => finish(out));
    signal?.addEventListener('abort', () => {
      child.kill();
      finish('');
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(JSON.stringify(call));
  });
}

export default function registerAgentDbPiGate(pi: {
  on(
    event: 'tool_call',
    handler: (
      event: { toolName?: string; input?: Record<string, unknown> },
      ctx?: { cwd?: string; signal?: AbortSignal },
    ) => Promise<PiGateResult | undefined>,
  ): void;
}): void {
  pi.on('tool_call', async (event, ctx) => {
    const argv = resolveGateArgv();
    if (argv.length === 0) {
      return { block: true, terminate: true, reason: FAILED_REASON };
    }
    const rawOut = await runGate(
      argv,
      {
        tool: event.toolName,
        input: event.input ?? {},
        cwd: ctx?.cwd || process.cwd(),
      },
      ctx?.signal,
    );
    try {
      const parsed = JSON.parse(rawOut) as PiGateResult;
      if (parsed && parsed.block === false) {
        return undefined;
      }
      return {
        block: true,
        reason: String(parsed?.reason || FAILED_REASON),
        ...(parsed?.terminate ? { terminate: true } : {}),
      };
    } catch {
      return { block: true, terminate: true, reason: FAILED_REASON };
    }
  });
}
`;

  return [
    {
      relativePath: '.pi/agentdb-gate.ts',
      content: extensionSource,
    },
    {
      relativePath: '.pi/agentdb-gate.json',
      content: `${JSON.stringify(gateConfig, null, 2)}\n`,
    },
  ];
}

export const CODEX_HOOK_ADAPTER: HookAdapterEmitter = {
  id: 'codex',
  cliFlag: '--codex',
  description: 'OpenAI Codex PreToolUse/PostToolUse hook config and stdin/stdout adapter.',
  pythonAdapterCode: CODEX_PYTHON_ADAPTER,
  pythonDecodeFn: '_decode_codex',
  pythonEncodeFn: '_encode_codex',
  emitArtifacts: emitCodexHookArtifacts,
};

export const CLAUDE_HOOK_ADAPTER: HookAdapterEmitter = {
  id: 'claude',
  cliFlag: '--claude',
  description:
    'Claude Code .claude/settings.json (PreToolUse/PostToolUse, onFailure: "block") and protocol adapter.',
  pythonAdapterCode: CLAUDE_PYTHON_ADAPTER,
  pythonDecodeFn: '_decode_claude',
  pythonEncodeFn: '_encode_claude',
  emitArtifacts: emitClaudeHookArtifacts,
};

export const AGY_HOOK_ADAPTER: HookAdapterEmitter = {
  id: 'agy',
  cliFlag: '--agy',
  description: 'Antigravity .agents/hooks.json (--agy, fail-closed deny) and protocol adapter.',
  pythonAdapterCode: AGY_PYTHON_ADAPTER,
  pythonDecodeFn: '_decode_agy',
  pythonEncodeFn: '_encode_agy',
  emitArtifacts: emitAgyHookArtifacts,
};

export const PI_HOOK_ADAPTER: HookAdapterEmitter = {
  id: 'pi',
  cliFlag: '--pi',
  description: 'Pi tool_call gate extension (.pi/agentdb-gate.ts) and pi_gate protocol adapter.',
  pythonAdapterCode: PI_PYTHON_ADAPTER,
  pythonDecodeFn: '_decode_pi',
  pythonEncodeFn: '_encode_pi',
  emitArtifacts: emitPiHookArtifacts,
};

export const BUILTIN_NATIVE_ADAPTERS: readonly HookAdapterEmitter[] = [
  CODEX_HOOK_ADAPTER,
  CLAUDE_HOOK_ADAPTER,
  AGY_HOOK_ADAPTER,
  PI_HOOK_ADAPTER,
];

const NATIVE_ADAPTER_BY_TARGET: Readonly<Record<NativeAdapterTarget, HookAdapterEmitter>> = {
  codex: CODEX_HOOK_ADAPTER,
  claude: CLAUDE_HOOK_ADAPTER,
  agy: AGY_HOOK_ADAPTER,
  pi: PI_HOOK_ADAPTER,
};

export function getNativeAdapter(target: NativeAdapterTarget): HookAdapterEmitter {
  return NATIVE_ADAPTER_BY_TARGET[target];
}

export function createBuiltinAdapterRegistry(
  extraAdapters: readonly HookAdapterEmitter[] = [],
): HookAdapterRegistry {
  return createAdapterRegistry([...BUILTIN_NATIVE_ADAPTERS, ...extraAdapters]);
}

export interface CompileNativeHookGateOptions extends CompileHookGateOptions {
  /** Native targets to embed into the compiled Python gate (defaults to all four targets). */
  readonly targets?: readonly NativeAdapterTarget[];
}

/**
 * Compile a HookSpec with the built-in native agent adapters (`--codex`, `--claude`, `--agy`, `--pi`).
 */
export function compileHookGateWithNativeAdapters(
  spec: HookSpec,
  options: CompileNativeHookGateOptions = {},
): CompiledHookGate {
  const targets = options.targets ?? NATIVE_ADAPTER_TARGETS;
  const uniqueTargets = [...new Set(targets)];
  const nativeAdapters = uniqueTargets.map((target) => getNativeAdapter(target));
  return compileHookGate(spec, {
    ...(options.adapterRegistry !== undefined ? { adapterRegistry: options.adapterRegistry } : {}),
    adapters: [...nativeAdapters, ...(options.adapters ?? [])],
  });
}

export interface EmitNativeHookBundleOptions extends AdapterEmitOptions {
  /** Targets to emit native config artifacts for (defaults to all four targets). */
  readonly targets?: readonly NativeAdapterTarget[];
}

export interface EmittedNativeHookBundle {
  readonly targets: readonly NativeAdapterTarget[];
  readonly artifacts: readonly EmittedAdapterArtifact[];
  readonly byTarget: Readonly<
    Partial<Record<NativeAdapterTarget, readonly EmittedAdapterArtifact[]>>
  >;
}

/**
 * Programmatically emit native host configuration files for one or more targets from a compiled gate.
 */
export function emitNativeHookBundle(
  compiled: CompiledHookGate,
  options: EmitNativeHookBundleOptions,
): EmittedNativeHookBundle {
  const targets = [...new Set(options.targets ?? NATIVE_ADAPTER_TARGETS)];
  const registry = createBuiltinAdapterRegistry();
  const artifacts: EmittedAdapterArtifact[] = [];
  const byTarget: Partial<Record<NativeAdapterTarget, readonly EmittedAdapterArtifact[]>> = {};

  for (const target of targets) {
    const emitted = registry.emitForTarget(target, compiled, options);
    byTarget[target] = emitted;
    artifacts.push(...emitted);
  }

  return {
    targets,
    artifacts,
    byTarget,
  };
}

export interface WriteNativeHookBundleOptions
  extends WriteCompiledHookGateOptions,
    Omit<AdapterEmitOptions, 'gatePath' | 'expectScriptSha256'> {
  /** Targets to compile and emit artifacts for (defaults to all four targets). */
  readonly targets?: readonly NativeAdapterTarget[];
  /** Override the gate path written into emitted configs (defaults to compiled `.pyc` or `.py` path). */
  readonly gatePathOverride?: string;
  /** Pin `--expect-script-sha256` to the written `.pyc` (or `.py`) SHA-256 (defaults to true). */
  readonly pinScriptSha256?: boolean;
  /** Additional custom adapters to embed alongside the selected native targets. */
  readonly extraAdapters?: readonly HookAdapterEmitter[];
}

export interface WrittenNativeHookArtifact {
  readonly target: NativeAdapterTarget;
  readonly relativePath: string;
  readonly absolutePath: string;
}

export interface WrittenNativeHookBundle {
  readonly compiled: CompiledHookGate;
  readonly gate: WrittenHookGate;
  readonly targets: readonly NativeAdapterTarget[];
  readonly artifacts: readonly WrittenNativeHookArtifact[];
}

/**
 * Compile a HookSpec, write the Python gate (`.py` + optional `.pyc`), and write native
 * host hook configurations for the requested targets (`codex`, `claude`, `agy`, `pi`).
 */
export function writeNativeHookBundle(
  spec: HookSpec,
  options: WriteNativeHookBundleOptions,
): WrittenNativeHookBundle {
  const targets = [...new Set(options.targets ?? NATIVE_ADAPTER_TARGETS)];
  const compiled = compileHookGateWithNativeAdapters(spec, {
    targets,
    ...(options.extraAdapters !== undefined ? { adapters: options.extraAdapters } : {}),
  });
  const gate = writeCompiledHookGate(compiled, {
    outDir: options.outDir,
    ...(options.fileName !== undefined ? { fileName: options.fileName } : {}),
    ...(options.precompileBytecode !== undefined
      ? { precompileBytecode: options.precompileBytecode }
      : {}),
    ...(options.pythonExecutable !== undefined
      ? { pythonExecutable: options.pythonExecutable }
      : {}),
  });

  const effectiveGatePath = options.gatePathOverride ?? gate.bytecodePath ?? gate.scriptPath;
  const effectiveScriptSha =
    options.pinScriptSha256 === false ? undefined : (gate.bytecodeSha256 ?? gate.scriptSha256);

  const emitOptions: AdapterEmitOptions = {
    gatePath: effectiveGatePath,
    ...(options.pythonExecutable !== undefined
      ? { pythonExecutable: options.pythonExecutable }
      : {}),
    ...(options.pinDigest !== undefined ? { pinDigest: options.pinDigest } : { pinDigest: true }),
    ...(effectiveScriptSha !== undefined ? { expectScriptSha256: effectiveScriptSha } : {}),
    ...(options.signalLogPath !== undefined ? { signalLogPath: options.signalLogPath } : {}),
    ...(options.timeoutSeconds !== undefined ? { timeoutSeconds: options.timeoutSeconds } : {}),
    ...(options.includePostToolUse !== undefined
      ? { includePostToolUse: options.includePostToolUse }
      : {}),
    ...(options.platform !== undefined
      ? { platform: options.platform }
      : { platform: process.platform === 'win32' ? 'win32' : 'posix' }),
    ...(options.extraArgs !== undefined ? { extraArgs: options.extraArgs } : {}),
  };

  const bundle = emitNativeHookBundle(compiled, {
    ...emitOptions,
    targets,
  });

  const writtenArtifacts: WrittenNativeHookArtifact[] = [];
  for (const target of targets) {
    const targetArtifacts = bundle.byTarget[target] ?? [];
    for (const artifact of targetArtifacts) {
      const absolutePath = join(options.outDir, artifact.relativePath);
      mkdirSync(dirname(absolutePath), { recursive: true });
      writeFileSync(absolutePath, artifact.content, {
        encoding: 'utf8',
        ...(artifact.executable ? { mode: 0o755 } : {}),
      });
      writtenArtifacts.push({
        target,
        relativePath: artifact.relativePath,
        absolutePath,
      });
    }
  }

  return {
    compiled,
    gate,
    targets,
    artifacts: writtenArtifacts,
  };
}
