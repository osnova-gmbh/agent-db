#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NATIVE_ADAPTER_TARGETS,
  writeNativeHookBundle,
  type NativeAdapterTarget,
  type WrittenNativeHookBundle,
} from './native-adapters.js';
import type { HookSpec } from './schema.js';

export const HOOK_COMPILER_CLI_HELP = [
  'Usage: agentdb-hook-compiler --spec <hook-spec.json> --out-dir <dir> [options]',
  '',
  'Targets (defaults to all four when none are specified):',
  '  --codex                 Emit Codex hook config (.codex/hooks.json, .codex/config.hooks.toml)',
  '  --claude                Emit Claude Code config (.claude/settings.json, PreToolUse/PostToolUse, onFailure: "block")',
  '  --agy                   Emit Antigravity config (.agents/hooks.json, --agy fail-closed deny)',
  '  --pi                    Emit Pi gate extension (.pi/agentdb-gate.ts, .pi/agentdb-gate.json)',
  '  --all                   Emit all four native targets',
  '',
  'Options:',
  '  --spec <path>           Path to declarative HookSpec JSON file (required)',
  '  --out-dir <dir>         Output directory for compiled Python gate and native configs (required)',
  '  --python <exe>          Python executable for bytecode compilation and emitted configs',
  '  --gate-name <file.py>   Output Python gate filename (default: agentdb_hook_gate.py)',
  '  --gate-path <path>      Override gate path written into emitted native configs',
  '  --signal-log <path>     Pass --signal-log <path> in emitted commands for local coding.hook_feedback JSONL',
  '  --timeout <seconds>     Override hook timeout in seconds',
  '  --platform <posix|win32> Command formatting platform for emitted configs',
  '  --no-pyc                Skip .pyc bytecode precompilation',
  '  --no-pin-digest         Omit --expect-digest pinning from emitted commands',
  '  --no-pin-script-sha     Omit --expect-script-sha256 pinning from emitted commands',
  '  --no-post-tool-use      Omit PostToolUse entries from emitted configs',
  '  --json                  Print machine-readable JSON summary to stdout',
  '  -h, --help              Show this help text',
].join('\n');

export interface ParsedHookCompilerCliArgs {
  readonly help: boolean;
  readonly specPath?: string;
  readonly outDir?: string;
  readonly targets: readonly NativeAdapterTarget[];
  readonly pythonExecutable?: string;
  readonly gateName?: string;
  readonly gatePathOverride?: string;
  readonly signalLogPath?: string;
  readonly timeoutSeconds?: number;
  readonly platform?: 'posix' | 'win32';
  readonly precompileBytecode: boolean;
  readonly pinDigest: boolean;
  readonly pinScriptSha256: boolean;
  readonly includePostToolUse: boolean;
  readonly jsonOutput: boolean;
}

export interface HookCompilerCliResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly written?: WrittenNativeHookBundle;
}

function readNextFlagValue(argv: readonly string[], index: number, flag: string): string {
  const next = argv[index + 1];
  if (next === undefined || next.startsWith('--')) {
    throw new Error(`${flag} requires a value`);
  }
  return next;
}

export function parseHookCompilerCliArgs(argv: readonly string[]): ParsedHookCompilerCliArgs {
  let help = false;
  let specPath: string | undefined;
  let outDir: string | undefined;
  const selectedTargets: NativeAdapterTarget[] = [];
  let selectAll = false;
  let pythonExecutable: string | undefined;
  let gateName: string | undefined;
  let gatePathOverride: string | undefined;
  let signalLogPath: string | undefined;
  let timeoutSeconds: number | undefined;
  let platform: 'posix' | 'win32' | undefined;
  let precompileBytecode = true;
  let pinDigest = true;
  let pinScriptSha256 = true;
  let includePostToolUse = true;
  let jsonOutput = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '-h' || arg === '--help') {
      help = true;
    } else if (arg === '--codex') {
      selectedTargets.push('codex');
    } else if (arg === '--claude') {
      selectedTargets.push('claude');
    } else if (arg === '--agy') {
      selectedTargets.push('agy');
    } else if (arg === '--pi') {
      selectedTargets.push('pi');
    } else if (arg === '--all') {
      selectAll = true;
    } else if (arg === '--spec') {
      specPath = readNextFlagValue(argv, i, arg);
      i += 1;
    } else if (arg === '--out-dir') {
      outDir = readNextFlagValue(argv, i, arg);
      i += 1;
    } else if (arg === '--python') {
      pythonExecutable = readNextFlagValue(argv, i, arg);
      i += 1;
    } else if (arg === '--gate-name') {
      gateName = readNextFlagValue(argv, i, arg);
      i += 1;
    } else if (arg === '--gate-path') {
      gatePathOverride = readNextFlagValue(argv, i, arg);
      i += 1;
    } else if (arg === '--signal-log') {
      signalLogPath = readNextFlagValue(argv, i, arg);
      i += 1;
    } else if (arg === '--timeout') {
      const raw = readNextFlagValue(argv, i, arg);
      const parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error(`--timeout must be a positive number (received ${JSON.stringify(raw)})`);
      }
      timeoutSeconds = parsed;
      i += 1;
    } else if (arg === '--platform') {
      const raw = readNextFlagValue(argv, i, arg);
      if (raw !== 'posix' && raw !== 'win32') {
        throw new Error(`--platform must be "posix" or "win32" (received ${JSON.stringify(raw)})`);
      }
      platform = raw;
      i += 1;
    } else if (arg === '--no-pyc') {
      precompileBytecode = false;
    } else if (arg === '--no-pin-digest') {
      pinDigest = false;
    } else if (arg === '--no-pin-script-sha') {
      pinScriptSha256 = false;
    } else if (arg === '--no-post-tool-use') {
      includePostToolUse = false;
    } else if (arg === '--json') {
      jsonOutput = true;
    } else {
      throw new Error(`Unknown CLI flag: ${arg}`);
    }
  }

  const targets: readonly NativeAdapterTarget[] =
    selectAll || selectedTargets.length === 0
      ? [...NATIVE_ADAPTER_TARGETS]
      : [...new Set(selectedTargets)];

  return {
    help,
    ...(specPath !== undefined ? { specPath } : {}),
    ...(outDir !== undefined ? { outDir } : {}),
    targets,
    ...(pythonExecutable !== undefined ? { pythonExecutable } : {}),
    ...(gateName !== undefined ? { gateName } : {}),
    ...(gatePathOverride !== undefined ? { gatePathOverride } : {}),
    ...(signalLogPath !== undefined ? { signalLogPath } : {}),
    ...(timeoutSeconds !== undefined ? { timeoutSeconds } : {}),
    ...(platform !== undefined ? { platform } : {}),
    precompileBytecode,
    pinDigest,
    pinScriptSha256,
    includePostToolUse,
    jsonOutput,
  };
}

export function runHookCompilerCli(argv: readonly string[]): HookCompilerCliResult {
  let parsed: ParsedHookCompilerCliArgs;
  try {
    parsed = parseHookCompilerCliArgs(argv);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      exitCode: 2,
      stdout: '',
      stderr: `Error: ${message}\n${HOOK_COMPILER_CLI_HELP}\n`,
    };
  }

  if (parsed.help) {
    return {
      exitCode: 0,
      stdout: `${HOOK_COMPILER_CLI_HELP}\n`,
      stderr: '',
    };
  }

  if (!parsed.specPath || !parsed.outDir) {
    return {
      exitCode: 2,
      stdout: '',
      stderr: `Error: --spec and --out-dir are required.\n${HOOK_COMPILER_CLI_HELP}\n`,
    };
  }

  try {
    const rawSpec = readFileSync(parsed.specPath, 'utf8');
    const spec = JSON.parse(rawSpec) as HookSpec;
    const written = writeNativeHookBundle(spec, {
      outDir: parsed.outDir,
      targets: parsed.targets,
      ...(parsed.gateName !== undefined ? { fileName: parsed.gateName } : {}),
      ...(parsed.gatePathOverride !== undefined
        ? { gatePathOverride: parsed.gatePathOverride }
        : {}),
      ...(parsed.pythonExecutable !== undefined
        ? { pythonExecutable: parsed.pythonExecutable }
        : {}),
      ...(parsed.signalLogPath !== undefined ? { signalLogPath: parsed.signalLogPath } : {}),
      ...(parsed.timeoutSeconds !== undefined ? { timeoutSeconds: parsed.timeoutSeconds } : {}),
      ...(parsed.platform !== undefined ? { platform: parsed.platform } : {}),
      precompileBytecode: parsed.precompileBytecode,
      pinDigest: parsed.pinDigest,
      pinScriptSha256: parsed.pinScriptSha256,
      includePostToolUse: parsed.includePostToolUse,
    });

    if (parsed.jsonOutput) {
      const summary = {
        ok: true,
        specId: written.compiled.specId,
        hookSpecDigest: written.compiled.hookSpecDigest,
        policyPayloadSha256: written.compiled.policyPayloadSha256,
        scriptPath: written.gate.scriptPath,
        scriptSha256: written.gate.scriptSha256,
        ...(written.gate.bytecodePath !== undefined
          ? { bytecodePath: written.gate.bytecodePath }
          : {}),
        ...(written.gate.bytecodeSha256 !== undefined
          ? { bytecodeSha256: written.gate.bytecodeSha256 }
          : {}),
        targets: written.targets,
        registeredAdapters: written.compiled.registeredAdapters,
        artifacts: written.artifacts,
      };
      return {
        exitCode: 0,
        stdout: `${JSON.stringify(summary, null, 2)}\n`,
        stderr: '',
        written,
      };
    }

    const lines = [
      `Compiled hook gate (${written.compiled.specId})`,
      `  hook_spec_digest: ${written.compiled.hookSpecDigest}`,
      `  script: ${written.gate.scriptPath}`,
      ...(written.gate.bytecodePath ? [`  bytecode: ${written.gate.bytecodePath}`] : []),
      `  targets: ${written.targets.join(', ')}`,
      ...written.artifacts.map((art) => `  artifact [${art.target}]: ${art.absolutePath}`),
    ];
    return {
      exitCode: 0,
      stdout: `${lines.join('\n')}\n`,
      stderr: '',
      written,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      exitCode: 1,
      stdout: '',
      stderr: `Error: ${message}\n`,
    };
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const result = runHookCompilerCli(process.argv.slice(2));
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exitCode = result.exitCode;
}
