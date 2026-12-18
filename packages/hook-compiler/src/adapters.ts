import type { CompiledHookGate } from './compiler.js';

export type BuiltinAdapterTarget = 'canonical' | 'codex' | 'claude' | 'agy' | 'pi';

export interface AdapterEmitOptions {
  /** Absolute or workspace-relative path to the compiled gate script (or .pyc bytecode). */
  readonly gatePath: string;
  /** Python executable command used to launch the gate (defaults to `python3` or `python`). */
  readonly pythonExecutable?: string;
  /** Whether to pass `--expect-digest <hook_spec_digest>` in the emitted command arguments. */
  readonly pinDigest?: boolean;
  /** Optional SHA-256 of the gate script/bytecode file to pass via `--expect-script-sha256`. */
  readonly expectScriptSha256?: string;
  /** Optional local JSONL file path passed via `--signal-log` for `coding.hook_feedback` signals. */
  readonly signalLogPath?: string;
  /** Optional hook timeout override in seconds (defaults to HookSpec lifecycle binding timeout). */
  readonly timeoutSeconds?: number;
  /** Whether to emit PostToolUse hook entries when PostTool is enabled in HookSpec (defaults to true). */
  readonly includePostToolUse?: boolean;
  /** Target platform formatting for shell-invoked hook commands (defaults to `'posix'`). */
  readonly platform?: 'posix' | 'win32';
  /** Additional host-specific arguments appended to the hook command. */
  readonly extraArgs?: readonly string[];
}

export interface EmittedAdapterArtifact {
  readonly relativePath: string;
  readonly content: string;
  readonly executable?: boolean;
}

/**
 * Pluggable hook adapter emitter interface.
 *
 * Host integrations (such as `--codex`, `--claude`, `--agy`, `--pi`) implement this
 * interface to plug stdin/stdout translators into the compiled Python gate and emit
 * native host hook configuration files without modifying the core compiler.
 */
export interface HookAdapterEmitter {
  readonly id: string;
  readonly cliFlag: string;
  readonly description: string;
  /** Optional self-contained Python code embedded into the compiled gate before self-hashing. */
  readonly pythonAdapterCode?: string;
  /** Python function name defined in `pythonAdapterCode` mapping host JSON -> canonical gate call. */
  readonly pythonDecodeFn?: string;
  /** Python function name defined in `pythonAdapterCode` mapping canonical verdict -> host stdout string. */
  readonly pythonEncodeFn?: string;
  /** Optional emitter for native host configuration files. */
  emitArtifacts?(
    compiled: CompiledHookGate,
    options: AdapterEmitOptions,
  ): readonly EmittedAdapterArtifact[];
}

export class HookAdapterRegistryError extends Error {
  readonly code = 'invalid_hook_adapter' as const;
  constructor(message: string) {
    super(message);
    this.name = 'HookAdapterRegistryError';
  }
}

export const RESERVED_ADAPTER_FLAGS: ReadonlySet<string> = new Set([
  '--expect-digest',
  '--expect-script-sha256',
  '--signal-log',
  '--self-check',
  '--help',
  '--version',
]);

const ADAPTER_ID_RE = /^[a-z][a-z0-9._-]{0,63}$/;
const CLI_FLAG_RE = /^--[a-z][a-z0-9-]{0,31}$/;
const PYTHON_IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/;

export function validateHookAdapterEmitter(adapter: HookAdapterEmitter): void {
  if (!ADAPTER_ID_RE.test(adapter.id)) {
    throw new HookAdapterRegistryError(
      `adapter id ${JSON.stringify(adapter.id)} must match [a-z][a-z0-9._-]{0,63}`,
    );
  }
  if (adapter.id === 'canonical') {
    throw new HookAdapterRegistryError('adapter id "canonical" is reserved by the core gate');
  }
  if (!CLI_FLAG_RE.test(adapter.cliFlag)) {
    throw new HookAdapterRegistryError(
      `adapter cliFlag ${JSON.stringify(adapter.cliFlag)} must match --[a-z][a-z0-9-]{0,31}`,
    );
  }
  if (RESERVED_ADAPTER_FLAGS.has(adapter.cliFlag)) {
    throw new HookAdapterRegistryError(
      `adapter cliFlag ${JSON.stringify(adapter.cliFlag)} is reserved by the core gate`,
    );
  }
  if (typeof adapter.description !== 'string' || adapter.description.trim().length === 0) {
    throw new HookAdapterRegistryError(
      `adapter "${adapter.id}" must provide a non-empty description`,
    );
  }
  const hasCode = adapter.pythonAdapterCode !== undefined;
  const hasDecode = adapter.pythonDecodeFn !== undefined;
  const hasEncode = adapter.pythonEncodeFn !== undefined;
  if (hasCode || hasDecode || hasEncode) {
    if (!hasCode || !hasDecode || !hasEncode) {
      throw new HookAdapterRegistryError(
        `adapter "${adapter.id}" must set pythonAdapterCode, pythonDecodeFn, and pythonEncodeFn together`,
      );
    }
    if (!PYTHON_IDENT_RE.test(adapter.pythonDecodeFn!)) {
      throw new HookAdapterRegistryError(
        `adapter "${adapter.id}" pythonDecodeFn must be a valid Python identifier`,
      );
    }
    if (!PYTHON_IDENT_RE.test(adapter.pythonEncodeFn!)) {
      throw new HookAdapterRegistryError(
        `adapter "${adapter.id}" pythonEncodeFn must be a valid Python identifier`,
      );
    }
    if (adapter.pythonAdapterCode!.trim().length === 0) {
      throw new HookAdapterRegistryError(
        `adapter "${adapter.id}" pythonAdapterCode must be non-empty when provided`,
      );
    }
  }
}

export class HookAdapterRegistry {
  readonly #byId = new Map<string, HookAdapterEmitter>();
  readonly #byFlag = new Map<string, HookAdapterEmitter>();

  register(adapter: HookAdapterEmitter): this {
    validateHookAdapterEmitter(adapter);
    if (this.#byId.has(adapter.id)) {
      throw new HookAdapterRegistryError(`duplicate hook adapter id "${adapter.id}"`);
    }
    if (this.#byFlag.has(adapter.cliFlag)) {
      throw new HookAdapterRegistryError(`duplicate hook adapter flag "${adapter.cliFlag}"`);
    }
    this.#byId.set(adapter.id, adapter);
    this.#byFlag.set(adapter.cliFlag, adapter);
    return this;
  }

  get(id: string): HookAdapterEmitter | undefined {
    return this.#byId.get(id);
  }

  getByFlag(cliFlag: string): HookAdapterEmitter | undefined {
    return this.#byFlag.get(cliFlag);
  }

  list(): readonly HookAdapterEmitter[] {
    return [...this.#byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  emitForTarget(
    id: string,
    compiled: CompiledHookGate,
    options: AdapterEmitOptions,
  ): readonly EmittedAdapterArtifact[] {
    const adapter = this.#byId.get(id);
    if (!adapter) {
      throw new HookAdapterRegistryError(`unknown hook adapter "${id}"`);
    }
    if (!adapter.emitArtifacts) {
      return [];
    }
    return adapter.emitArtifacts(compiled, options);
  }
}

export function createAdapterRegistry(
  initial: readonly HookAdapterEmitter[] = [],
): HookAdapterRegistry {
  const registry = new HookAdapterRegistry();
  for (const adapter of initial) {
    registry.register(adapter);
  }
  return registry;
}
