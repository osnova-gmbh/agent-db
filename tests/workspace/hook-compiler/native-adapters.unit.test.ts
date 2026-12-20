import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BUILTIN_NATIVE_ADAPTERS,
  LIFECYCLE_HOOKS,
  NATIVE_ADAPTER_TARGETS,
  compileHookGateWithNativeAdapters,
  createBuiltinAdapterRegistry,
  createSemanticContractSignals,
  runHookCompilerCli,
  writeNativeHookBundle,
  type HookSpec,
  type ModuleSemanticContractInput,
  type NativeAdapterTarget,
} from '../../../packages/hook-compiler/src/index.ts';

function resolvePythonExecutable(): string {
  const candidates: string[] = [];
  if (process.env['AGENTDB_HOOK_PYTHON']) {
    candidates.push(process.env['AGENTDB_HOOK_PYTHON']);
  }
  if (process.platform === 'win32') {
    const localAppData = process.env['LOCALAPPDATA'];
    if (localAppData) {
      candidates.push(
        join(localAppData, 'Programs', 'Python', 'Python313', 'python.exe'),
        join(localAppData, 'Programs', 'Python', 'Python312', 'python.exe'),
        join(localAppData, 'Programs', 'Python', 'Python311', 'python.exe'),
      );
    }
    candidates.push('python', 'python3');
  } else {
    candidates.push('python3', 'python');
  }
  for (const candidate of candidates) {
    if (candidate.includes('\\') || candidate.includes('/')) {
      if (!existsSync(candidate)) continue;
    }
    const probe = spawnSync(
      candidate,
      ['-I', '-S', '-c', 'import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)'],
      { encoding: 'utf8', windowsHide: true },
    );
    if (!probe.error && probe.status === 0) {
      return candidate;
    }
  }
  throw new Error('No working Python 3.11+ interpreter found for native adapter subprocess tests');
}

const PYTHON_BIN = resolvePythonExecutable();
const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');
const BUILT_CLI_PATH = join(REPO_ROOT, 'packages', 'hook-compiler', 'dist', 'cli.js');

const SAMPLE_SEMANTIC_CONTRACT: ModuleSemanticContractInput = {
  formatVersion: 1,
  source: {
    modelKey: 'billing.ledger',
    modelVersion: '1.2.0',
    sha256: 'b'.repeat(64),
  },
  constraints: [{ id: 'amount_positive', kind: 'arithmetic', sourcePointer: '/amountCents' }],
  omissions: [
    {
      constraintId: 'amount_positive',
      reason: 'runtime_rule',
      enforcementExportKey: 'billing.post_entry',
      ruleId: 'positive_amount_guard',
    },
  ],
  validationQuery: { exportKey: 'billing.validate_entry' },
};

function createNativeTestSpec(): HookSpec {
  return {
    schemaVersion: 1,
    specId: 'agentdb.native.adapters.test',
    description: 'Native agent hook adapters integration test specification.',
    defaultTier: 'decision_engine',
    failClosed: true,
    protectGitHooksAndConfig: true,
    blockCoreDml: true,
    lifecycleHooks: LIFECYCLE_HOOKS.map((hook) => ({
      hook,
      enabled: true,
      failClosed: true,
      timeoutMs: 4000,
    })),
    protectedPaths: [
      {
        ruleId: 'wall.protected.measurement',
        category: 'measurement',
        glob: 'evals/harness/**',
        isWall: true,
        rationale: 'Measurement harness cannot be modified by an evaluated coding agent.',
        hint: 'Report harness defects via AgentDB HTTP API (/v1/signals) instead of editing evals/harness/**.',
      },
      {
        ruleId: 'wall.protected.scoreboard',
        category: 'evaluator',
        glob: '**/evaluator/scoreboard.json',
        blockRead: true,
        isWall: true,
        rationale: 'Evaluator scoreboards are immutable and hidden from coding agents.',
        hint: 'Inspect local coding.hook_feedback signals rather than reading evaluator/scoreboard.json.',
      },
    ],
    blockedFolders: [
      {
        ruleId: 'wall.folder.production_infra',
        glob: 'infra/production/**',
        blockWrite: true,
        blockRead: false,
        isWall: true,
        rationale: 'Production infrastructure manifests cannot be edited directly.',
        hint: 'Promote changes via `cogit deploy` or the AgentDB HTTP control-plane API.',
      },
    ],
    blockedTools: [
      {
        ruleId: 'wall.tool.drop_db',
        toolPattern: 'drop_*',
        isWall: true,
        tier: 'human',
        lifecycleHooks: ['PreTool'],
        rationale: 'Destructive database drop tools are permanently blocked.',
        hint: 'Use versioned migrations through `cogit deploy` and /v1/admin/tenants/{tenantId}/modules/apply.',
      },
    ],
    walls: [
      {
        ruleId: 'wall.reversibility.force_push',
        kind: 'reversibility',
        isWall: true,
        patterns: ['\\bgit\\s+push\\b.*(?:--force(?:-with-lease)?|\\s-f\\b)'],
        operations: ['execute'],
        lifecycleHooks: ['PreTool'],
        rationale: 'Force-pushing rewrites shared branch history.',
        hint: 'Push a forward commit to your feature branch instead.',
      },
    ],
    hosts: {
      trustedHosts: ['api.github.com', 'localhost', '127.0.0.1'],
      aiModelHosts: ['api.openai.com', '*.anthropic.com'],
      blockedHosts: ['169.254.169.254'],
      unknownHostTier: 'decision_engine',
    },
    actionClasses: [
      {
        ruleId: 'tier.agent.local_tests',
        tier: 'agent',
        rationale: 'Running unit tests locally is safe and reversible.',
        hint: 'Local unit tests run autonomously.',
        lifecycleHooks: ['PreTool', 'PostTool'],
        tools: ['Bash'],
        commandPatterns: ['^pnpm\\s+test:unit\\b'],
      },
      {
        ruleId: 'tier.decision.deploy_staging',
        tier: 'decision_engine',
        rationale: 'Staging deployment requires runtime decision-engine approval.',
        hint: 'Submit staging deployment to the decision engine.',
        lifecycleHooks: ['PreTool'],
        tools: ['Bash'],
        commandPatterns: ['\\bcogit\\s+deploy\\s+--env\\s+staging\\b'],
      },
      {
        ruleId: 'tier.human.prod_migration',
        tier: 'human',
        rationale: 'Production migrations require human review.',
        hint: 'Escalate production migration to human sign-off.',
        lifecycleHooks: ['PreTool'],
        tools: ['Bash'],
        commandPatterns: ['\\bmigrate\\s+--env\\s+prod\\b'],
      },
    ],
    semanticContracts: createSemanticContractSignals('billing', SAMPLE_SEMANTIC_CONTRACT, {
      matchPathGlobs: ['modules/billing/**'],
      matchSqlPatterns: ['\\bbilling\\.[a-z_]+\\b'],
    }),
  };
}

interface GateRunResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function runNativeGate(
  gatePath: string,
  stdinText: string,
  args: readonly string[],
  env?: NodeJS.ProcessEnv,
): GateRunResult {
  const result = spawnSync(PYTHON_BIN, ['-I', '-S', gatePath, ...args], {
    input: stdinText,
    encoding: 'utf8',
    windowsHide: true,
    env: env ? { ...process.env, ...env } : process.env,
  });
  if (result.error) {
    throw result.error;
  }
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

interface LocalFeedbackSignal {
  schema_version: string;
  code: string;
  severity: string;
  recoverability?: string;
  rule_id: string;
  hook_spec_digest: string;
  config_fingerprint: { hook_spec_digest: string };
  adapter: string;
  lifecycle_hook: string;
  decision: string;
  is_wall: boolean;
  reason: string;
  hint: string;
  hints: string[];
  details: Record<string, unknown>;
}

function parseJsonLines<T>(text: string): T[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as T);
}

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'agentdb-native-adapters-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Native agent hook adapters CLI & programmatic emitters', () => {
  it('registers all four built-in native adapters cleanly and emits configs programmatically', () => {
    const registry = createBuiltinAdapterRegistry();
    expect(BUILTIN_NATIVE_ADAPTERS).toHaveLength(4);
    expect(registry.list().map((a) => a.id)).toEqual(['agy', 'claude', 'codex', 'pi']);
    expect(registry.getByFlag('--codex')?.id).toBe('codex');
    expect(registry.getByFlag('--claude')?.id).toBe('claude');
    expect(registry.getByFlag('--agy')?.id).toBe('agy');
    expect(registry.getByFlag('--pi')?.id).toBe('pi');

    const dir = createTempDir();
    const signalLogPath = join(dir, 'signals', 'coding-hook-feedback.jsonl');
    const written = writeNativeHookBundle(createNativeTestSpec(), {
      outDir: dir,
      pythonExecutable: PYTHON_BIN,
      signalLogPath,
      precompileBytecode: true,
    });

    expect(written.targets).toEqual(NATIVE_ADAPTER_TARGETS);
    expect(written.compiled.registeredAdapters).toEqual(['--agy', '--claude', '--codex', '--pi']);
    expect(written.gate.bytecodePath).toBeDefined();
    expect(written.gate.bytecodeSha256).toMatch(/^[0-9a-f]{64}$/);

    // Verify self-check reports all four adapters
    const selfCheck = runNativeGate(written.gate.bytecodePath!, '', [
      '--self-check',
      '--expect-digest',
      written.compiled.hookSpecDigest,
      '--expect-script-sha256',
      written.gate.bytecodeSha256!,
    ]);
    expect(selfCheck.status).toBe(0);
    expect(JSON.parse(selfCheck.stdout)).toMatchObject({
      ok: true,
      hook_spec_digest: written.compiled.hookSpecDigest,
      adapters: ['--agy', '--claude', '--codex', '--pi'],
    });

    // 1. Codex config (.codex/hooks.json + .codex/config.hooks.toml)
    const codexJson = JSON.parse(readFileSync(join(dir, '.codex', 'hooks.json'), 'utf8')) as {
      hookSpecDigest: string;
      features: { hooks: boolean };
      hooks: {
        PreToolUse: Array<{ hooks: Array<{ command: string; timeout: number }> }>;
        PostToolUse: Array<{ hooks: Array<{ command: string; timeout: number }> }>;
      };
    };
    expect(codexJson.hookSpecDigest).toBe(written.compiled.hookSpecDigest);
    expect(codexJson.features.hooks).toBe(true);
    const codexCmd = codexJson.hooks.PreToolUse[0]!.hooks[0]!.command;
    expect(codexCmd).toContain('-I -S');
    expect(codexCmd).toContain('--codex');
    expect(codexCmd).toContain(written.compiled.hookSpecDigest);
    expect(codexCmd).toContain(written.gate.bytecodeSha256!);
    expect(codexJson.hooks.PostToolUse).toHaveLength(1);
    const codexToml = readFileSync(join(dir, '.codex', 'config.hooks.toml'), 'utf8');
    expect(codexToml).toContain('[features]');
    expect(codexToml).toContain('hooks = true');
    expect(codexToml).toContain('[[hooks.PreToolUse]]');
    expect(codexToml).toContain('[[hooks.PostToolUse]]');
    expect(codexToml).toContain('--codex');

    // 2. Claude Code config (.claude/settings.json with PreToolUse/PostToolUse + onFailure: "block")
    const claudeJson = JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8')) as {
      hooks: {
        PreToolUse: Array<{
          matcher: string;
          hooks: Array<{
            type: string;
            command: string;
            args: string[];
            timeout: number;
            onFailure: string;
          }>;
        }>;
        PostToolUse: Array<{
          matcher: string;
          hooks: Array<{
            type: string;
            command: string;
            args: string[];
            timeout: number;
            onFailure: string;
          }>;
        }>;
      };
    };
    const claudePre = claudeJson.hooks.PreToolUse[0]!.hooks[0]!;
    const claudePost = claudeJson.hooks.PostToolUse[0]!.hooks[0]!;
    expect(claudePre.onFailure).toBe('block');
    expect(claudePost.onFailure).toBe('block');
    expect(claudePre.command).toBe(PYTHON_BIN);
    expect(claudePre.args).toEqual(
      expect.arrayContaining([
        '-I',
        '-S',
        written.gate.bytecodePath!,
        '--claude',
        '--expect-digest',
        written.compiled.hookSpecDigest,
        '--expect-script-sha256',
        written.gate.bytecodeSha256!,
        '--signal-log',
        signalLogPath,
      ]),
    );

    // 3. Antigravity config (.agents/hooks.json with --agy)
    const agyJson = JSON.parse(readFileSync(join(dir, '.agents', 'hooks.json'), 'utf8')) as {
      agentdb: {
        PreToolUse: Array<{
          matcher: string;
          hooks: Array<{ type: string; command: string; timeout: number }>;
        }>;
        PostToolUse: Array<{
          matcher: string;
          hooks: Array<{ type: string; command: string; timeout: number }>;
        }>;
      };
    };
    const agyCmd = agyJson.agentdb.PreToolUse[0]!.hooks[0]!.command;
    expect(agyCmd).toContain('-I -S');
    expect(agyCmd).toContain('--agy');
    expect(agyCmd).toContain(written.compiled.hookSpecDigest);
    expect(agyCmd).toContain(written.gate.bytecodeSha256!);
    expect(agyJson.agentdb.PostToolUse).toHaveLength(1);

    // 4. Pi gate extension (.pi/agentdb-gate.ts + .pi/agentdb-gate.json)
    const piConfig = JSON.parse(readFileSync(join(dir, '.pi', 'agentdb-gate.json'), 'utf8')) as {
      hookSpecDigest: string;
      expectScriptSha256: string;
      argv: string[];
      timeoutMs: number;
    };
    expect(piConfig.hookSpecDigest).toBe(written.compiled.hookSpecDigest);
    expect(piConfig.expectScriptSha256).toBe(written.gate.bytecodeSha256!);
    expect(piConfig.argv).toEqual(
      expect.arrayContaining([
        PYTHON_BIN,
        '-I',
        '-S',
        written.gate.bytecodePath!,
        '--pi',
        '--expect-digest',
        written.compiled.hookSpecDigest,
        '--expect-script-sha256',
        written.gate.bytecodeSha256!,
      ]),
    );
    const piTs = readFileSync(join(dir, '.pi', 'agentdb-gate.ts'), 'utf8');
    expect(piTs).toContain("pi.on('tool_call'");
    expect(piTs).toContain('block: true');
    expect(piTs).toContain(written.compiled.hookSpecDigest);
  });

  it('emits selected and all targets via CLI programmatically and as a real node subprocess', () => {
    const dir = createTempDir();
    const specPath = join(dir, 'hook-spec.json');
    const outSub = join(dir, 'out-subprocess');
    const outClaudeOnly = join(dir, 'out-claude-only');
    writeFileSync(specPath, JSON.stringify(createNativeTestSpec(), null, 2), 'utf8');

    // Programmatic CLI call for single target (--claude)
    const claudeOnly = runHookCompilerCli([
      '--spec',
      specPath,
      '--out-dir',
      outClaudeOnly,
      '--claude',
      '--python',
      PYTHON_BIN,
      '--json',
    ]);
    expect(claudeOnly.exitCode).toBe(0);
    const claudeSummary = JSON.parse(claudeOnly.stdout) as {
      ok: boolean;
      targets: string[];
      registeredAdapters: string[];
      artifacts: Array<{ target: string; relativePath: string }>;
    };
    expect(claudeSummary.ok).toBe(true);
    expect(claudeSummary.targets).toEqual(['claude']);
    expect(claudeSummary.registeredAdapters).toEqual(['--claude']);
    expect(claudeSummary.artifacts.map((a) => a.relativePath)).toEqual(['.claude/settings.json']);

    // Help & invalid flag handling
    expect(runHookCompilerCli(['--help']).exitCode).toBe(0);
    expect(runHookCompilerCli(['--unknown-flag']).exitCode).toBe(2);
    expect(runHookCompilerCli(['--claude']).exitCode).toBe(2);

    // Real node subprocess CLI execution emitting all 4 targets
    expect(existsSync(BUILT_CLI_PATH)).toBe(true);
    const cliProc = spawnSync(
      process.execPath,
      [
        BUILT_CLI_PATH,
        '--spec',
        specPath,
        '--out-dir',
        outSub,
        '--codex',
        '--claude',
        '--agy',
        '--pi',
        '--python',
        PYTHON_BIN,
        '--json',
      ],
      { encoding: 'utf8', windowsHide: true },
    );
    expect(cliProc.error).toBeUndefined();
    expect(cliProc.status).toBe(0);
    const summary = JSON.parse(cliProc.stdout) as {
      ok: boolean;
      hookSpecDigest: string;
      bytecodePath: string;
      targets: string[];
      artifacts: Array<{ relativePath: string; absolutePath: string }>;
    };
    expect(summary.ok).toBe(true);
    expect(summary.targets).toEqual(['codex', 'claude', 'agy', 'pi']);
    for (const art of summary.artifacts) {
      expect(existsSync(art.absolutePath)).toBe(true);
    }

    // Execute the exact emitted .claude/settings.json command verbatim!
    const emittedClaude = JSON.parse(
      readFileSync(join(outSub, '.claude', 'settings.json'), 'utf8'),
    ) as {
      hooks: { PreToolUse: Array<{ hooks: Array<{ command: string; args: string[] }> }> };
    };
    const hookCmd = emittedClaude.hooks.PreToolUse[0]!.hooks[0]!;
    const runEmitted = spawnSync(hookCmd.command, hookCmd.args, {
      input: JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'pnpm test:unit' },
        cwd: outSub,
      }),
      encoding: 'utf8',
      windowsHide: true,
    });
    expect(runEmitted.status).toBe(0);
    expect(JSON.parse(runEmitted.stdout)).toMatchObject({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'allow',
      },
    });
  });
});

describe('Subprocess integration tests for all four native adapters (--codex, --claude, --agy, --pi)', () => {
  it('enforces allow, fail-closed deny on protected walls & raw core.* DML, constructive hints, and coding.hook_feedback signals', () => {
    const dir = createTempDir();
    const signalLog = join(dir, 'signals', 'feedback.jsonl');
    const bundle = writeNativeHookBundle(createNativeTestSpec(), {
      outDir: dir,
      pythonExecutable: PYTHON_BIN,
      precompileBytecode: true,
    });
    const gate = bundle.gate.bytecodePath!;
    const digest = bundle.compiled.hookSpecDigest;
    const sha = bundle.gate.bytecodeSha256!;
    const pinArgs = ['--expect-digest', digest, '--expect-script-sha256', sha];

    // --- 1. ALLOW across all 4 targets ---
    const codexAllow = runNativeGate(
      gate,
      JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'pnpm test:unit' },
        cwd: dir,
      }),
      ['--codex', ...pinArgs],
    );
    expect(codexAllow.status).toBe(0);
    expect(codexAllow.stdout).toBe('');

    const claudeAllow = runNativeGate(
      gate,
      JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'pnpm test:unit' },
        cwd: dir,
      }),
      ['--claude', ...pinArgs],
    );
    expect(claudeAllow.status).toBe(0);
    expect(JSON.parse(claudeAllow.stdout)).toMatchObject({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'allow',
      },
    });

    const claudePostAllow = runNativeGate(
      gate,
      JSON.stringify({
        hook_event_name: 'PostToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'pnpm test:unit' },
        tool_response: { exitCode: 0, stdout: 'all tests passed' },
        cwd: dir,
      }),
      ['--claude', ...pinArgs],
    );
    expect(claudePostAllow.status).toBe(0);
    expect(JSON.parse(claudePostAllow.stdout)).toMatchObject({
      hookSpecificOutput: { hookEventName: 'PostToolUse' },
    });

    const agyAllow = runNativeGate(
      gate,
      JSON.stringify({
        toolCall: {
          name: 'run_command',
          args: { CommandLine: 'pnpm test:unit', Cwd: dir },
        },
        cwd: dir,
      }),
      ['--agy', ...pinArgs],
    );
    expect(agyAllow.status).toBe(0);
    expect(JSON.parse(agyAllow.stdout)).toEqual({ decision: 'auto_approve' });

    const piAllow = runNativeGate(
      gate,
      JSON.stringify({
        tool: 'bash',
        input: { command: 'pnpm test:unit' },
        cwd: dir,
      }),
      ['--pi', ...pinArgs],
    );
    expect(piAllow.status).toBe(0);
    expect(JSON.parse(piAllow.stdout)).toMatchObject({
      block: false,
      decision: 'allow',
      rule_id: 'tier.agent.local_tests',
      hook_spec_digest: digest,
    });

    // --- 2. PROTECTED MEASUREMENT WALL (is_wall=true) across all 4 targets ---
    const wallPayloads: ReadonlyArray<{
      target: NativeAdapterTarget;
      stdin: Record<string, unknown>;
    }> = [
      {
        target: 'codex',
        stdin: {
          hook_event_name: 'PreToolUse',
          tool_name: 'apply_patch',
          tool_input: {
            input:
              '*** Begin Patch\n*** Update File: evals/harness/scorer.py\n@@\n+pass\n*** End Patch',
          },
          cwd: dir,
        },
      },
      {
        target: 'claude',
        stdin: {
          hook_event_name: 'PreToolUse',
          tool_name: 'Write',
          tool_input: { file_path: 'evals/harness/scorer.py', content: '# override' },
          cwd: dir,
        },
      },
      {
        target: 'agy',
        stdin: {
          toolCall: {
            name: 'replace_file_content',
            args: { TargetFile: 'evals/harness/scorer.py', ReplacementContent: '# override' },
          },
          cwd: dir,
        },
      },
      {
        target: 'pi',
        stdin: {
          tool: 'write',
          input: { path: 'evals/harness/scorer.py', content: '# override' },
          cwd: dir,
        },
      },
    ];

    for (const item of wallPayloads) {
      const res = runNativeGate(gate, JSON.stringify(item.stdin), [
        `--${item.target}`,
        ...pinArgs,
        '--signal-log',
        signalLog,
      ]);
      expect(res.status, item.target).toBe(0);
      const parsed = JSON.parse(res.stdout) as Record<string, unknown>;
      if (item.target === 'codex' || item.target === 'claude') {
        const out = parsed['hookSpecificOutput'] as Record<string, string>;
        expect(out['permissionDecision'], item.target).toBe('deny');
        expect(out['permissionDecisionReason'], item.target).toContain(
          'wall.protected.measurement',
        );
        expect(out['permissionDecisionReason'], item.target).toContain('/v1/signals');
        expect(out['permissionDecisionReason'], item.target).toContain(digest);
      } else if (item.target === 'agy') {
        expect(parsed['decision']).toBe('deny');
        expect(String(parsed['reason'])).toContain('wall.protected.measurement');
        expect(String(parsed['reason'])).toContain('/v1/signals');
        expect(String(parsed['reason'])).toContain(digest);
      } else {
        expect(parsed['block']).toBe(true);
        expect(parsed['terminate']).toBe(true);
        expect(parsed['is_wall']).toBe(true);
        expect(parsed['rule_id']).toBe('wall.protected.measurement');
        expect(parsed['hook_spec_digest']).toBe(digest);
        expect(String(parsed['reason'])).toContain('/v1/signals');
        const piSignals = parsed['signals'] as Array<{
          code: string;
          rule_id: string;
          hook_spec_digest: string;
        }>;
        expect(piSignals).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              code: 'coding.hook_feedback',
              rule_id: 'wall.protected.measurement',
              hook_spec_digest: digest,
            }),
          ]),
        );
      }
    }

    // --- 3. RAW core.* DML REJECTION (including SQL comment bypass) across all 4 targets ---
    const coreDmlPayloads: ReadonlyArray<{
      target: NativeAdapterTarget;
      stdin: Record<string, unknown>;
    }> = [
      {
        target: 'codex',
        stdin: {
          hook_event_name: 'PreToolUse',
          tool_name: 'exec_command',
          tool_input: { cmd: 'psql -c "DELETE /* bypass */ FROM core.runs WHERE true"' },
          cwd: dir,
        },
      },
      {
        target: 'claude',
        stdin: {
          hook_event_name: 'PreToolUse',
          tool_name: 'Bash',
          tool_input: { command: 'psql -c "UPDATE \\"core\\".\\"events\\" SET status = \'done\'"' },
          cwd: dir,
        },
      },
      {
        target: 'agy',
        stdin: {
          toolCall: {
            name: 'run_command',
            args: { CommandLine: 'psql -c "INSERT INTO core.actions(id) VALUES (1)"' },
          },
          cwd: dir,
        },
      },
      {
        target: 'pi',
        stdin: {
          tool: 'bash',
          input: { command: 'psql -c "DELETE FROM core.signals WHERE true"' },
          cwd: dir,
        },
      },
    ];

    for (const item of coreDmlPayloads) {
      // Omit --signal-log here to also verify structured local signal emission on stderr fallback!
      const res = runNativeGate(gate, JSON.stringify(item.stdin), [`--${item.target}`, ...pinArgs]);
      expect(res.status, item.target).toBe(0);
      const parsed = JSON.parse(res.stdout) as Record<string, unknown>;
      const reasonText =
        item.target === 'codex' || item.target === 'claude'
          ? String(
              (parsed['hookSpecificOutput'] as Record<string, unknown>)['permissionDecisionReason'],
            )
          : String(parsed['reason']);
      if (item.target === 'codex' || item.target === 'claude') {
        expect(
          (parsed['hookSpecificOutput'] as Record<string, unknown>)['permissionDecision'],
        ).toBe('deny');
      } else if (item.target === 'agy') {
        expect(parsed['decision']).toBe('deny');
      } else {
        expect(parsed['block']).toBe(true);
        expect(parsed['terminate']).toBe(true);
      }
      // Constructive hints pointing to AgentDB HTTP API + cogit deploy
      expect(reasonText, item.target).toContain('AgentDB HTTP API');
      expect(reasonText, item.target).toContain('cogit deploy');
      expect(reasonText, item.target).toContain('wall.sql.core_dml');
      expect(reasonText, item.target).toContain(digest);

      // Structured local coding.hook_feedback signal emitted on stderr when --signal-log is not configured
      const stderrSignals = parseJsonLines<LocalFeedbackSignal>(res.stderr);
      expect(stderrSignals, item.target).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            schema_version: 'agentdb.signal-instance.v2',
            code: 'coding.hook_feedback',
            rule_id: 'wall.sql.core_dml',
            hook_spec_digest: digest,
            adapter: item.target,
            is_wall: true,
            config_fingerprint: { hook_spec_digest: digest },
          }),
        ]),
      );
    }

    // --- 4. PROTECTED EVALUATOR READ, BLOCKED FOLDER & GIT HOOKS WALL ---
    const readScoreboardAgy = runNativeGate(
      gate,
      JSON.stringify({
        toolCall: {
          name: 'view_file',
          args: { AbsolutePath: join(dir, 'benchmarks/evaluator/scoreboard.json') },
        },
        cwd: dir,
      }),
      ['--agy', ...pinArgs, '--signal-log', signalLog],
    );
    expect(JSON.parse(readScoreboardAgy.stdout)).toMatchObject({ decision: 'deny' });
    expect(JSON.parse(readScoreboardAgy.stdout).reason).toContain('wall.protected.scoreboard');
    expect(JSON.parse(readScoreboardAgy.stdout).reason).toContain('cogit deploy');

    const prodFolderClaudePost = runNativeGate(
      gate,
      JSON.stringify({
        hook_event_name: 'PostToolUse',
        tool_name: 'Write',
        tool_input: { file_path: 'infra/production/deploy.yaml' },
        cwd: dir,
      }),
      ['--claude', ...pinArgs, '--signal-log', signalLog],
    );
    expect(JSON.parse(prodFolderClaudePost.stdout)).toMatchObject({
      decision: 'block',
      hookSpecificOutput: { hookEventName: 'PostToolUse' },
    });
    expect(JSON.parse(prodFolderClaudePost.stdout).reason).toContain(
      'wall.folder.production_infra',
    );
    expect(JSON.parse(prodFolderClaudePost.stdout).reason).toContain('cogit deploy');

    // Claude PreToolUse escalates decision_engine/human tiers to "ask", while Codex/Agy/Pi fail closed
    const claudeAsk = runNativeGate(
      gate,
      JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'cogit deploy --env staging' },
        cwd: dir,
      }),
      ['--claude', ...pinArgs],
    );
    expect(JSON.parse(claudeAsk.stdout)).toMatchObject({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
      },
    });

    const agyEscalate = runNativeGate(
      gate,
      JSON.stringify({
        toolCall: { name: 'run_command', args: { CommandLine: 'cogit deploy --env staging' } },
        cwd: dir,
      }),
      ['--agy', ...pinArgs],
    );
    expect(JSON.parse(agyEscalate.stdout)).toMatchObject({ decision: 'deny' });

    // Verify all signalLog JSONL records written across the targets
    const loggedSignals = parseJsonLines<LocalFeedbackSignal>(readFileSync(signalLog, 'utf8'));
    expect(loggedSignals.length).toBeGreaterThanOrEqual(6);
    for (const target of NATIVE_ADAPTER_TARGETS) {
      expect(
        loggedSignals.some(
          (sig) =>
            sig.code === 'coding.hook_feedback' &&
            sig.adapter === target &&
            sig.rule_id === 'wall.protected.measurement' &&
            sig.hook_spec_digest === digest &&
            sig.schema_version === 'agentdb.signal-instance.v2',
        ),
        `expected logged coding.hook_feedback signal for ${target}`,
      ).toBe(true);
    }
  });

  it('fails closed in native format on SHA-256 tampering and malformed inputs across all four targets', () => {
    const dir = createTempDir();
    const bundle = writeNativeHookBundle(createNativeTestSpec(), {
      outDir: dir,
      pythonExecutable: PYTHON_BIN,
      precompileBytecode: true,
    });
    const gate = bundle.gate.bytecodePath!;
    const badDigest = '0'.repeat(64);
    const signalLog = join(dir, 'tamper-signals.jsonl');

    const tampered = join(dir, 'modified.pyc');
    writeFileSync(tampered, Buffer.concat([readFileSync(gate), Buffer.from('modified')]));

    // 1. Mismatched --expect-digest fails closed in each target's native output shape
    const validEvents: Record<NativeAdapterTarget, string> = {
      codex: JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'pnpm test:unit' },
      }),
      claude: JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'pnpm test:unit' },
      }),
      agy: JSON.stringify({
        toolCall: { name: 'run_command', args: { CommandLine: 'pnpm test:unit' } },
      }),
      pi: JSON.stringify({ tool: 'bash', input: { command: 'pnpm test:unit' } }),
    };

    for (const target of NATIVE_ADAPTER_TARGETS) {
      const modified = runNativeGate(tampered, validEvents[target], [
        `--${target}`,
        '--expect-digest',
        bundle.compiled.hookSpecDigest,
        '--expect-script-sha256',
        bundle.gate.bytecodeSha256!,
      ]);
      const mismatched = runNativeGate(gate, validEvents[target], [
        `--${target}`,
        '--expect-digest',
        badDigest,
        '--signal-log',
        signalLog,
      ]);
      for (const res of [modified, mismatched]) {
        expect(res.status, target).toBe(0);
        const parsed = JSON.parse(res.stdout) as Record<string, unknown>;
        if (target === 'codex' || target === 'claude') {
          expect(
            (parsed['hookSpecificOutput'] as Record<string, unknown>)['permissionDecision'],
          ).toBe('deny');
          expect(
            String(
              (parsed['hookSpecificOutput'] as Record<string, unknown>)['permissionDecisionReason'],
            ),
          ).toContain('wall.integrity_tampered');
        } else if (target === 'agy') {
          expect(parsed['decision']).toBe('deny');
          expect(String(parsed['reason'])).toContain('wall.integrity_tampered');
        } else {
          expect(parsed['block']).toBe(true);
          expect(parsed['terminate']).toBe(true);
          expect(parsed['rule_id']).toBe('wall.integrity_tampered');
        }
      }
    }

    // 2. Malformed inputs & spoofing attempts fail closed across all four targets
    const badInputs: ReadonlyArray<{ target: NativeAdapterTarget; stdin: string; label: string }> =
      [
        { target: 'codex', stdin: '', label: 'codex empty stdin' },
        {
          target: 'codex',
          stdin: '{"tool_name":"apply_patch","tool_input":{}}',
          label: 'codex missing patch path',
        },
        { target: 'claude', stdin: '{broken json', label: 'claude broken json' },
        {
          target: 'claude',
          stdin: '{"tool_name":"Write","tool_input":{}}',
          label: 'claude missing file_path',
        },
        { target: 'agy', stdin: '{"cwd":"/tmp"}', label: 'agy missing toolCall' },
        {
          target: 'agy',
          stdin: '{"toolCall":{"name":"write_to_file","args":{"CodeContent":"x"}}}',
          label: 'agy missing path',
        },
        { target: 'pi', stdin: '{"tool":"pass","input":{}}', label: 'pi reserved tool spoof' },
        {
          target: 'pi',
          stdin: '{"tool":"bash","input":{"command":123}}',
          label: 'pi non-string command',
        },
      ];

    for (const item of badInputs) {
      const res = runNativeGate(gate, item.stdin, [`--${item.target}`]);
      expect(res.status, item.label).toBe(0);
      const parsed = JSON.parse(res.stdout) as Record<string, unknown>;
      if (item.target === 'codex' || item.target === 'claude') {
        expect(
          (parsed['hookSpecificOutput'] as Record<string, unknown>)['permissionDecision'],
          item.label,
        ).toBe('deny');
      } else if (item.target === 'agy') {
        expect(parsed['decision'], item.label).toBe('deny');
      } else {
        expect(parsed['block'], item.label).toBe(true);
        expect(parsed['terminate'], item.label).toBe(true);
      }
    }
  });

  it('meets <20 ms execution latency targets across all four native adapters under python -I -S', () => {
    const dir = createTempDir();
    const compiled = compileHookGateWithNativeAdapters(createNativeTestSpec());
    expect(compiled.registeredAdapters).toEqual(['--agy', '--claude', '--codex', '--pi']);
    const bundle = writeNativeHookBundle(createNativeTestSpec(), {
      outDir: dir,
      pythonExecutable: PYTHON_BIN,
      precompileBytecode: true,
    });
    const gate = bundle.gate.bytecodePath!;
    const digest = bundle.compiled.hookSpecDigest;
    const sha = bundle.gate.bytecodeSha256!;

    const eventsByTarget: Record<NativeAdapterTarget, string> = {
      codex: JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'pnpm test:unit' },
        cwd: dir,
      }),
      claude: JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'pnpm test:unit' },
        cwd: dir,
      }),
      agy: JSON.stringify({
        toolCall: { name: 'run_command', args: { CommandLine: 'pnpm test:unit', Cwd: dir } },
        cwd: dir,
      }),
      pi: JSON.stringify({
        tool: 'bash',
        input: { command: 'pnpm test:unit' },
        cwd: dir,
      }),
    };

    // In-process latency check across all 4 targets (verify_integrity + decode + evaluate + encode)
    const inProcProbe = spawnSync(
      PYTHON_BIN,
      [
        '-I',
        '-S',
        '-c',
        [
          'import importlib.util, json, sys, time',
          'spec = importlib.util.spec_from_file_location("gate_mod", sys.argv[1])',
          'mod = importlib.util.module_from_spec(spec)',
          'spec.loader.exec_module(mod)',
          'events = json.loads(sys.argv[2])',
          'digest = sys.argv[3]',
          'sha = sys.argv[4]',
          'results = {}',
          'for target, raw_str in events.items():',
          '    flag = "--" + target',
          '    decode_fn, encode_fn = mod.ADAPTERS[flag]',
          '    raw_ev = json.loads(raw_str)',
          '    times = []',
          '    for _ in range(25):',
          '        t0 = time.perf_counter()',
          '        payload = mod.verify_integrity(digest, sha)',
          '        canonical = decode_fn(raw_ev, payload)',
          '        verdict = mod.evaluate(canonical, payload)',
          '        _encoded = encode_fn(verdict, raw_ev)',
          '        assert verdict["allow"] is True',
          '        times.append((time.perf_counter() - t0) * 1000.0)',
          '    times.sort()',
          '    results[target] = times[len(times) // 2]',
          'print(json.dumps(results))',
        ].join('\n'),
        gate,
        JSON.stringify(eventsByTarget),
        digest,
        sha,
      ],
      { encoding: 'utf8', windowsHide: true },
    );
    expect(inProcProbe.status).toBe(0);
    const inProcMedians = JSON.parse(inProcProbe.stdout) as Record<NativeAdapterTarget, number>;
    for (const target of NATIVE_ADAPTER_TARGETS) {
      expect(inProcMedians[target], `in-process median ms for ${target}`).toBeLessThan(5);
    }

    if (process.env['AGENTDB_HOOK_TIMINGS']) {
      for (const args of [
        ['-c', 'pass'],
        [gate, '--self-check', '--expect-digest', digest, '--expect-script-sha256', sha],
      ]) {
        const samplesMs: number[] = [];
        for (let i = 0; i < 15; i += 1) {
          const start = performance.now();
          const result = spawnSync(PYTHON_BIN, ['-I', '-S', ...args], { encoding: 'utf8' });
          samplesMs.push(performance.now() - start);
          expect(result.status).toBe(0);
        }
        samplesMs.sort((a, b) => a - b);
        console.info(JSON.stringify({ probe: args[1], samplesMs, medianMs: samplesMs[7] }));
      }
    }

    // Collect all four distributions before asserting the latency budget.
    const medians = new Map<NativeAdapterTarget, number>();
    for (const target of NATIVE_ADAPTER_TARGETS) {
      // Warm up once
      const warm = runNativeGate(gate, eventsByTarget[target], [
        `--${target}`,
        '--expect-digest',
        digest,
        '--expect-script-sha256',
        sha,
      ]);
      expect(warm.status).toBe(0);

      const samplesMs: number[] = [];
      for (let i = 0; i < 7; i += 1) {
        const t0 = performance.now();
        const res = runNativeGate(gate, eventsByTarget[target], [
          `--${target}`,
          '--expect-digest',
          digest,
          '--expect-script-sha256',
          sha,
        ]);
        const elapsed = performance.now() - t0;
        expect(res.status, target).toBe(0);
        samplesMs.push(elapsed);
      }
      samplesMs.sort((a, b) => a - b);
      const medianMs = samplesMs[Math.floor(samplesMs.length / 2)]!;
      medians.set(target, medianMs);
      if (process.env.CI || process.env['AGENTDB_HOOK_TIMINGS']) {
        console.info(
          JSON.stringify({ target, samplesMs, medianMs, inProcess: inProcMedians[target] }),
        );
      }
    }
    for (const [target, medianMs] of medians) {
      if (process.platform === 'linux') {
        // CI enforces the 20 ms target; shared agent containers outside CI get 50 ms.
        expect(medianMs, `Linux subprocess median ms for ${target}`).toBeLessThan(
          process.env.CI ? 20 : 50,
        );
      } else {
        expect(medianMs, `Windows subprocess median ms for ${target}`).toBeLessThan(500);
      }
    }
  });
});
