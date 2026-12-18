import { canonicalJson, sha256Hex } from './canonical.js';

export const HOOK_SPEC_SCHEMA_VERSION = 1 as const;

export const LIFECYCLE_HOOKS = [
  'PreAgent',
  'PostAgent',
  'PreLLM',
  'PostLLM',
  'PreTool',
  'PostTool',
] as const;
export type LifecycleHook = (typeof LIFECYCLE_HOOKS)[number];

export const ACTION_CLASS_TIERS = ['agent', 'decision_engine', 'human'] as const;
export type ActionClassTier = (typeof ACTION_CLASS_TIERS)[number];

export const HOOK_DECISIONS = ['allow', 'deny', 'require_decision', 'require_review'] as const;
export type HookDecision = (typeof HOOK_DECISIONS)[number];

export const RULE_EFFECTS = [
  'allow',
  'deny',
  'require_decision',
  'require_review',
  'signal',
] as const;
export type RuleEffect = (typeof RULE_EFFECTS)[number];

export const WALL_KINDS = [
  'reversibility',
  'reach',
  'measurement',
  'sql_dml',
  'path',
  'tool',
  'host',
  'custom',
] as const;
export type WallKind = (typeof WALL_KINDS)[number];

export const PROTECTED_PATH_CATEGORIES = [
  'measurement',
  'evaluator',
  'wall',
  'policy',
  'secret',
] as const;
export type ProtectedPathCategory = (typeof PROTECTED_PATH_CATEGORIES)[number];

export const OPERATION_KINDS = ['read', 'write', 'execute', 'network', 'sql'] as const;
export type OperationKind = (typeof OPERATION_KINDS)[number];

export const SIGNAL_SEVERITIES = ['info', 'warning', 'error', 'critical'] as const;
export type SignalSeverity = (typeof SIGNAL_SEVERITIES)[number];

export const SIGNAL_RECOVERABILITIES = [
  'automatic_retry',
  'agent_replan',
  'requires_user_input',
  'requires_operator',
  'nonrecoverable',
] as const;
export type SignalRecoverability = (typeof SIGNAL_RECOVERABILITIES)[number];

export type ScalarDetailValue = string | number | boolean | null;

export interface SignalEmissionSpec {
  readonly code: string;
  readonly severity?: SignalSeverity;
  readonly recoverability?: SignalRecoverability;
  readonly details?: Readonly<Record<string, ScalarDetailValue>>;
}

export interface LifecycleHookBinding {
  readonly hook: LifecycleHook;
  readonly enabled?: boolean;
  readonly failClosed?: boolean;
  readonly timeoutMs?: number;
  readonly matchTools?: readonly string[];
  readonly matchOperations?: readonly OperationKind[];
}

export interface ActionClassRule {
  readonly ruleId: string;
  readonly tier: ActionClassTier;
  readonly effect?: RuleEffect;
  readonly isWall?: boolean;
  readonly rationale: string;
  readonly hint: string;
  readonly lifecycleHooks?: readonly LifecycleHook[];
  readonly operations?: readonly OperationKind[];
  readonly tools?: readonly string[];
  readonly commandPatterns?: readonly string[];
  readonly pathGlobs?: readonly string[];
  readonly hosts?: readonly string[];
  readonly emitSignals?: readonly SignalEmissionSpec[];
  readonly expiresAt?: string;
  readonly ablateOnModelChange?: boolean;
}

export interface WallRule {
  readonly ruleId: string;
  readonly kind: WallKind;
  readonly isWall: true;
  readonly rationale: string;
  readonly hint: string;
  readonly patterns: readonly string[];
  readonly operations?: readonly OperationKind[];
  readonly lifecycleHooks?: readonly LifecycleHook[];
  readonly emitSignals?: readonly SignalEmissionSpec[];
}

export interface BlockedFolderRule {
  readonly ruleId: string;
  readonly glob: string;
  readonly blockRead?: boolean;
  readonly blockWrite?: boolean;
  readonly isWall?: boolean;
  readonly rationale: string;
  readonly hint: string;
}

export interface BlockedToolRule {
  readonly ruleId: string;
  readonly toolPattern: string;
  readonly isWall?: boolean;
  readonly tier?: ActionClassTier;
  readonly lifecycleHooks?: readonly LifecycleHook[];
  readonly rationale: string;
  readonly hint: string;
}

export interface BlockedSqlPatternRule {
  readonly ruleId: string;
  readonly pattern: string;
  readonly caseInsensitive?: boolean;
  readonly isWall?: boolean;
  readonly rationale: string;
  readonly hint: string;
  readonly emitSignals?: readonly SignalEmissionSpec[];
}

export interface ProtectedPathRule {
  readonly ruleId: string;
  readonly category: ProtectedPathCategory;
  readonly glob: string;
  readonly blockRead?: boolean;
  readonly isWall: true;
  readonly rationale: string;
  readonly hint: string;
}

export interface HostPolicySpec {
  readonly trustedHosts?: readonly string[];
  readonly aiModelHosts?: readonly string[];
  readonly blockedHosts?: readonly string[];
  readonly unknownHostTier?: ActionClassTier | 'deny';
  readonly unknownHostHint?: string;
  readonly blockedHostHint?: string;
}

export interface SemanticContractSignalRule {
  readonly moduleKey: string;
  readonly modelKey?: string;
  readonly modelVersion?: string;
  readonly contractSha256?: string;
  readonly constraintId: string;
  readonly ruleId: string;
  readonly enforcementExportKey: string;
  readonly validationQueryExportKey?: string;
  readonly matchPathGlobs?: readonly string[];
  readonly matchSqlPatterns?: readonly string[];
  readonly matchCommandPatterns?: readonly string[];
  readonly hint: string;
  readonly signalCode?: string;
}

/**
 * Declarative specification for agent execution & coding governance hooks.
 */
export interface HookSpec {
  readonly schemaVersion: 1;
  readonly specId: string;
  readonly description?: string;
  readonly defaultTier?: ActionClassTier;
  readonly failClosed?: boolean;
  readonly protectGitHooksAndConfig?: boolean;
  readonly blockCoreDml?: boolean;
  readonly lifecycleHooks: readonly LifecycleHookBinding[];
  readonly actionClasses?: readonly ActionClassRule[];
  readonly walls?: readonly WallRule[];
  readonly blockedFolders?: readonly BlockedFolderRule[];
  readonly blockedTools?: readonly BlockedToolRule[];
  readonly blockedSqlPatterns?: readonly BlockedSqlPatternRule[];
  readonly protectedPaths?: readonly ProtectedPathRule[];
  readonly hosts?: HostPolicySpec;
  readonly semanticContracts?: readonly SemanticContractSignalRule[];
}

export interface NormalizedSignalEmission {
  readonly code: string;
  readonly severity: SignalSeverity;
  readonly recoverability?: SignalRecoverability;
  readonly details: Readonly<Record<string, ScalarDetailValue>>;
}

export interface NormalizedLifecycleHookBinding {
  readonly hook: LifecycleHook;
  readonly enabled: boolean;
  readonly failClosed: boolean;
  readonly timeoutMs: number;
  readonly matchTools: readonly string[];
  readonly matchOperations: readonly OperationKind[];
}

export interface NormalizedActionClassRule {
  readonly ruleId: string;
  readonly tier: ActionClassTier;
  readonly effect: RuleEffect;
  readonly isWall: boolean;
  readonly rationale: string;
  readonly hint: string;
  readonly lifecycleHooks: readonly LifecycleHook[];
  readonly operations: readonly OperationKind[];
  readonly tools: readonly string[];
  readonly commandPatterns: readonly string[];
  readonly pathGlobs: readonly string[];
  readonly hosts: readonly string[];
  readonly emitSignals: readonly NormalizedSignalEmission[];
  readonly expiresAt?: string;
  readonly ablateOnModelChange: boolean;
}

export interface NormalizedWallRule {
  readonly ruleId: string;
  readonly kind: WallKind;
  readonly isWall: true;
  readonly rationale: string;
  readonly hint: string;
  readonly patterns: readonly string[];
  readonly operations: readonly OperationKind[];
  readonly lifecycleHooks: readonly LifecycleHook[];
  readonly emitSignals: readonly NormalizedSignalEmission[];
}

export interface NormalizedBlockedFolderRule {
  readonly ruleId: string;
  readonly glob: string;
  readonly blockRead: boolean;
  readonly blockWrite: boolean;
  readonly isWall: boolean;
  readonly rationale: string;
  readonly hint: string;
}

export interface NormalizedBlockedToolRule {
  readonly ruleId: string;
  readonly toolPattern: string;
  readonly isWall: boolean;
  readonly tier: ActionClassTier;
  readonly lifecycleHooks: readonly LifecycleHook[];
  readonly rationale: string;
  readonly hint: string;
}

export interface NormalizedBlockedSqlPatternRule {
  readonly ruleId: string;
  readonly pattern: string;
  readonly caseInsensitive: boolean;
  readonly isWall: boolean;
  readonly rationale: string;
  readonly hint: string;
  readonly emitSignals: readonly NormalizedSignalEmission[];
}

export interface NormalizedProtectedPathRule {
  readonly ruleId: string;
  readonly category: ProtectedPathCategory;
  readonly glob: string;
  readonly blockRead: boolean;
  readonly isWall: true;
  readonly rationale: string;
  readonly hint: string;
}

export interface NormalizedHostPolicySpec {
  readonly trustedHosts: readonly string[];
  readonly aiModelHosts: readonly string[];
  readonly blockedHosts: readonly string[];
  readonly unknownHostTier: ActionClassTier | 'deny';
  readonly unknownHostHint: string;
  readonly blockedHostHint: string;
}

export interface NormalizedSemanticContractSignalRule {
  readonly moduleKey: string;
  readonly modelKey?: string;
  readonly modelVersion?: string;
  readonly contractSha256?: string;
  readonly constraintId: string;
  readonly ruleId: string;
  readonly enforcementExportKey: string;
  readonly validationQueryExportKey?: string;
  readonly matchPathGlobs: readonly string[];
  readonly matchSqlPatterns: readonly string[];
  readonly matchCommandPatterns: readonly string[];
  readonly hint: string;
  readonly signalCode: string;
}

export interface NormalizedHookSpec {
  readonly schemaVersion: 1;
  readonly specId: string;
  readonly description: string;
  readonly defaultTier: ActionClassTier;
  readonly failClosed: boolean;
  readonly protectGitHooksAndConfig: boolean;
  readonly blockCoreDml: boolean;
  readonly lifecycleHooks: readonly NormalizedLifecycleHookBinding[];
  readonly actionClasses: readonly NormalizedActionClassRule[];
  readonly walls: readonly NormalizedWallRule[];
  readonly blockedFolders: readonly NormalizedBlockedFolderRule[];
  readonly blockedTools: readonly NormalizedBlockedToolRule[];
  readonly blockedSqlPatterns: readonly NormalizedBlockedSqlPatternRule[];
  readonly protectedPaths: readonly NormalizedProtectedPathRule[];
  readonly hosts: NormalizedHostPolicySpec;
  readonly semanticContracts: readonly NormalizedSemanticContractSignalRule[];
}

export interface HookSpecValidationIssue {
  readonly path: string;
  readonly message: string;
}

export class HookSpecValidationError extends Error {
  readonly code = 'invalid_hook_spec' as const;
  constructor(readonly issues: readonly HookSpecValidationIssue[]) {
    const summary = issues.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
    super(`Invalid HookSpec: ${summary}`);
    this.name = 'HookSpecValidationError';
  }
}

/** Structural compatibility shape for module-kit SemanticContract inputs. */
export interface ModuleSemanticContractInput {
  readonly formatVersion: 1;
  readonly source: {
    readonly modelKey: string;
    readonly modelVersion: string;
    readonly sha256: string;
  };
  readonly constraints: readonly {
    readonly id: string;
    readonly kind: string;
    readonly sourcePointer: string;
  }[];
  readonly omissions: readonly {
    readonly constraintId: string;
    readonly reason: 'runtime_rule' | 'validation_query';
    readonly enforcementExportKey: string;
    readonly ruleId: string;
  }[];
  readonly validationQuery?: { readonly exportKey: string };
}

export interface SemanticContractSignalOptions {
  readonly matchPathGlobs?: readonly string[];
  readonly matchSqlPatterns?: readonly string[];
  readonly matchCommandPatterns?: readonly string[];
  readonly signalCode?: string;
}

const IDENTIFIER_RE = /^[a-z0-9][a-z0-9._:-]{1,127}$/i;
const SIGNAL_CODE_RE = /^[a-z][a-z0-9._-]{1,95}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const HOST_PATTERN_RE =
  /^(?:\*\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

const MAX_REGEX_LENGTH = 1024;
const MAX_LIST_ITEMS = 256;
const MIN_TIMEOUT_MS = 100;
const MAX_TIMEOUT_MS = 30_000;
const DEFAULT_TIMEOUT_MS = 5_000;

const LIFECYCLE_HOOK_SET = new Set<string>(LIFECYCLE_HOOKS);
const ACTION_TIER_SET = new Set<string>(ACTION_CLASS_TIERS);
const RULE_EFFECT_SET = new Set<string>(RULE_EFFECTS);
const WALL_KIND_SET = new Set<string>(WALL_KINDS);
const PROTECTED_CATEGORY_SET = new Set<string>(PROTECTED_PATH_CATEGORIES);
const OPERATION_SET = new Set<string>(OPERATION_KINDS);
const SEVERITY_SET = new Set<string>(SIGNAL_SEVERITIES);
const RECOVERABILITY_SET = new Set<string>(SIGNAL_RECOVERABILITIES);

const DEFAULT_CORE_DML_PATTERN = [
  '\\b(?:insert\\s+into|update|delete\\s+from|truncate(?:\\s+table)?|drop\\s+table|alter\\s+table)',
  '\\s+(?:only\\s+)?(?:"?core"?\\s*\\.\\s*"?[a-z_][a-z0-9_]*"?)',
].join('');

/**
 * Default non-expiring wall blocking direct DML/DDL mutations against protected core schema tables.
 */
export function createDefaultCoreDmlSqlRules(): readonly BlockedSqlPatternRule[] {
  return [
    {
      ruleId: 'wall.sql.core_dml',
      pattern: DEFAULT_CORE_DML_PATTERN,
      caseInsensitive: true,
      isWall: true,
      rationale:
        'Direct SQL mutations against core schema tables bypass invariants and audit trails.',
      hint: 'Use the AgentDB HTTP API (/v1/admin/tenants/{tenantId}/modules/apply, /v1/governance/decisions, /v1/signals) or registered module command exports / `cogit deploy` instead of direct core schema DML.',
      emitSignals: [
        {
          code: 'coding.hook_feedback',
          severity: 'error',
          recoverability: 'agent_replan',
          details: { surface: 'core_sql_dml' },
        },
      ],
    },
  ];
}

/**
 * Derive hook-level SemanticContract signal rules from a module SemanticContract manifest.
 */
export function createSemanticContractSignals(
  moduleKey: string,
  contract: ModuleSemanticContractInput,
  options: SemanticContractSignalOptions = {},
): readonly SemanticContractSignalRule[] {
  const signalCode = options.signalCode ?? 'coding.hook_feedback';
  const validationExport = contract.validationQuery?.exportKey;
  return contract.omissions.map((omission) => {
    const hintParts = [
      `Module "${moduleKey}" enforces semantic constraint "${omission.constraintId}" via export "${omission.enforcementExportKey}" (rule "${omission.ruleId}").`,
    ];
    if (validationExport) {
      hintParts.push(`Pre-validate inputs using query export "${validationExport}".`);
    }
    const base: SemanticContractSignalRule = {
      moduleKey,
      modelKey: contract.source.modelKey,
      modelVersion: contract.source.modelVersion,
      contractSha256: contract.source.sha256,
      constraintId: omission.constraintId,
      ruleId: `semantic.${moduleKey}.${omission.ruleId}`,
      enforcementExportKey: omission.enforcementExportKey,
      ...(validationExport !== undefined ? { validationQueryExportKey: validationExport } : {}),
      ...(options.matchPathGlobs !== undefined ? { matchPathGlobs: options.matchPathGlobs } : {}),
      ...(options.matchSqlPatterns !== undefined
        ? { matchSqlPatterns: options.matchSqlPatterns }
        : {}),
      ...(options.matchCommandPatterns !== undefined
        ? { matchCommandPatterns: options.matchCommandPatterns }
        : {}),
      hint: hintParts.join(' '),
      signalCode,
    };
    return base;
  });
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value) as object | null;
  return proto === null || proto === Object.prototype;
}

function assertAllowedKeys(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  path: string,
  issues: HookSpecValidationIssue[],
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      issues.push({ path: `${path}.${key}`, message: 'unknown property' });
    }
  }
}

function readNonEmptyString(
  value: unknown,
  path: string,
  issues: HookSpecValidationIssue[],
  maxLength = 1024,
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    issues.push({ path, message: 'must be a non-empty string' });
    return '';
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    issues.push({ path, message: `must be at most ${maxLength} characters` });
  }
  return trimmed;
}

function readIdentifier(value: unknown, path: string, issues: HookSpecValidationIssue[]): string {
  const str = readNonEmptyString(value, path, issues, 128);
  if (str && !IDENTIFIER_RE.test(str)) {
    issues.push({ path, message: 'must match identifier pattern [a-z0-9][a-z0-9._:-]{1,127}' });
  }
  return str;
}

function readBoolean(
  value: unknown,
  defaultValue: boolean,
  path: string,
  issues: HookSpecValidationIssue[],
): boolean {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'boolean') {
    issues.push({ path, message: 'must be a boolean' });
    return defaultValue;
  }
  return value;
}

function readStringArray(
  value: unknown,
  path: string,
  issues: HookSpecValidationIssue[],
  options: { required?: boolean; maxLength?: number } = {},
): string[] {
  if (value === undefined) {
    if (options.required) {
      issues.push({ path, message: 'must be a non-empty string array' });
    }
    return [];
  }
  if (!Array.isArray(value)) {
    issues.push({ path, message: 'must be an array of strings' });
    return [];
  }
  if (options.required && value.length === 0) {
    issues.push({ path, message: 'must contain at least one item' });
  }
  if (value.length > MAX_LIST_ITEMS) {
    issues.push({ path, message: `must contain at most ${MAX_LIST_ITEMS} items` });
  }
  const out: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const item = readNonEmptyString(value[i], `${path}[${i}]`, issues, options.maxLength ?? 512);
    if (item) out.push(item);
  }
  return out;
}

function validateRegexPattern(
  pattern: string,
  path: string,
  issues: HookSpecValidationIssue[],
): string {
  if (pattern.length > MAX_REGEX_LENGTH) {
    issues.push({ path, message: `regex must be at most ${MAX_REGEX_LENGTH} characters` });
    return pattern;
  }
  try {
    new RegExp(pattern);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'invalid regular expression';
    issues.push({ path, message: `invalid regex: ${msg}` });
  }
  return pattern;
}

function readRegexArray(
  value: unknown,
  path: string,
  issues: HookSpecValidationIssue[],
  required = false,
): string[] {
  const items = readStringArray(value, path, issues, { required, maxLength: MAX_REGEX_LENGTH });
  for (let i = 0; i < items.length; i += 1) {
    validateRegexPattern(items[i]!, `${path}[${i}]`, issues);
  }
  return items;
}

function readHostArray(value: unknown, path: string, issues: HookSpecValidationIssue[]): string[] {
  const items = readStringArray(value, path, issues, { maxLength: 255 });
  const normalized: string[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const host = items[i]!.toLowerCase();
    if (
      host !== 'localhost' &&
      host !== '::1' &&
      !IPV4_RE.test(host) &&
      !HOST_PATTERN_RE.test(host)
    ) {
      issues.push({
        path: `${path}[${i}]`,
        message: 'must be a valid hostname, wildcard domain (*.example.com), or IP address',
      });
    } else {
      normalized.push(host);
    }
  }
  return [...new Set(normalized)].sort();
}

function readEnumArray<T extends string>(
  value: unknown,
  allowed: ReadonlySet<string>,
  defaultValue: readonly T[],
  path: string,
  issues: HookSpecValidationIssue[],
): T[] {
  if (value === undefined) return [...defaultValue];
  if (!Array.isArray(value)) {
    issues.push({ path, message: 'must be an array' });
    return [...defaultValue];
  }
  if (value.length > MAX_LIST_ITEMS) {
    issues.push({ path, message: `must contain at most ${MAX_LIST_ITEMS} items` });
  }
  const seen = new Set<T>();
  for (let i = 0; i < value.length; i += 1) {
    const item = value[i];
    if (typeof item !== 'string' || !allowed.has(item)) {
      issues.push({
        path: `${path}[${i}]`,
        message: `must be one of: ${[...allowed].join(', ')}`,
      });
      continue;
    }
    seen.add(item as T);
  }
  return [...seen];
}

function parseSignalEmissions(
  value: unknown,
  path: string,
  issues: HookSpecValidationIssue[],
): NormalizedSignalEmission[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    issues.push({ path, message: 'must be an array' });
    return [];
  }
  const out: NormalizedSignalEmission[] = [];
  const allowed = new Set(['code', 'severity', 'recoverability', 'details']);
  for (let i = 0; i < value.length; i += 1) {
    const itemPath = `${path}[${i}]`;
    const raw = value[i];
    if (!isPlainRecord(raw)) {
      issues.push({ path: itemPath, message: 'must be a plain object' });
      continue;
    }
    assertAllowedKeys(raw, allowed, itemPath, issues);
    const code = readNonEmptyString(raw['code'], `${itemPath}.code`, issues, 96);
    if (code && !SIGNAL_CODE_RE.test(code)) {
      issues.push({ path: `${itemPath}.code`, message: 'must match [a-z][a-z0-9._-]{1,95}' });
    }
    let severity: SignalSeverity = 'info';
    if (raw['severity'] !== undefined) {
      if (typeof raw['severity'] !== 'string' || !SEVERITY_SET.has(raw['severity'])) {
        issues.push({
          path: `${itemPath}.severity`,
          message: `must be one of: ${SIGNAL_SEVERITIES.join(', ')}`,
        });
      } else {
        severity = raw['severity'] as SignalSeverity;
      }
    }
    let recoverability: SignalRecoverability | undefined;
    if (raw['recoverability'] !== undefined) {
      if (
        typeof raw['recoverability'] !== 'string' ||
        !RECOVERABILITY_SET.has(raw['recoverability'])
      ) {
        issues.push({
          path: `${itemPath}.recoverability`,
          message: `must be one of: ${SIGNAL_RECOVERABILITIES.join(', ')}`,
        });
      } else {
        recoverability = raw['recoverability'] as SignalRecoverability;
      }
    }
    const details: Record<string, ScalarDetailValue> = {};
    if (raw['details'] !== undefined) {
      if (!isPlainRecord(raw['details'])) {
        issues.push({ path: `${itemPath}.details`, message: 'must be a plain object' });
      } else {
        for (const [k, v] of Object.entries(raw['details'])) {
          if (
            v !== null &&
            typeof v !== 'string' &&
            typeof v !== 'boolean' &&
            (typeof v !== 'number' || !Number.isFinite(v))
          ) {
            issues.push({
              path: `${itemPath}.details.${k}`,
              message: 'must be a finite number, string, boolean, or null',
            });
          } else {
            details[k] = v;
          }
        }
      }
    }
    out.push({
      code,
      severity,
      ...(recoverability !== undefined ? { recoverability } : {}),
      details,
    });
  }
  return out;
}

function tierToDefaultEffect(tier: ActionClassTier): HookDecision {
  if (tier === 'agent') return 'allow';
  if (tier === 'decision_engine') return 'require_decision';
  return 'require_review';
}

function registerUniqueRuleId(
  ruleId: string,
  seen: Set<string>,
  path: string,
  issues: HookSpecValidationIssue[],
): void {
  if (!ruleId) return;
  if (seen.has(ruleId)) {
    issues.push({ path, message: `duplicate ruleId "${ruleId}"` });
    return;
  }
  seen.add(ruleId);
}

/**
 * Strictly validate and normalize a declarative HookSpec.
 * Rejects unknown fields, duplicate rule IDs, malformed regexes, non-wall overrides on walls,
 * and expiring/ablatable flags on wall rules.
 */
export function validateHookSpec(input: unknown): NormalizedHookSpec {
  const issues: HookSpecValidationIssue[] = [];
  if (!isPlainRecord(input)) {
    throw new HookSpecValidationError([{ path: '$', message: 'HookSpec must be a plain object' }]);
  }

  const rootAllowed = new Set([
    'schemaVersion',
    'specId',
    'description',
    'defaultTier',
    'failClosed',
    'protectGitHooksAndConfig',
    'blockCoreDml',
    'lifecycleHooks',
    'actionClasses',
    'walls',
    'blockedFolders',
    'blockedTools',
    'blockedSqlPatterns',
    'protectedPaths',
    'hosts',
    'semanticContracts',
  ]);
  assertAllowedKeys(input, rootAllowed, '$', issues);

  if (input['schemaVersion'] !== HOOK_SPEC_SCHEMA_VERSION) {
    issues.push({
      path: '$.schemaVersion',
      message: `must equal ${HOOK_SPEC_SCHEMA_VERSION}`,
    });
  }

  const specId = readIdentifier(input['specId'], '$.specId', issues);
  const description =
    input['description'] === undefined
      ? ''
      : readNonEmptyString(input['description'], '$.description', issues, 1024);

  let defaultTier: ActionClassTier = 'decision_engine';
  if (input['defaultTier'] !== undefined) {
    if (typeof input['defaultTier'] !== 'string' || !ACTION_TIER_SET.has(input['defaultTier'])) {
      issues.push({
        path: '$.defaultTier',
        message: `must be one of: ${ACTION_CLASS_TIERS.join(', ')}`,
      });
    } else {
      defaultTier = input['defaultTier'] as ActionClassTier;
    }
  }

  const failClosed = readBoolean(input['failClosed'], true, '$.failClosed', issues);
  const protectGitHooksAndConfig = readBoolean(
    input['protectGitHooksAndConfig'],
    true,
    '$.protectGitHooksAndConfig',
    issues,
  );
  const blockCoreDml = readBoolean(input['blockCoreDml'], true, '$.blockCoreDml', issues);

  // Lifecycle hooks
  const lifecycleHooks: NormalizedLifecycleHookBinding[] = [];
  const seenHooks = new Set<LifecycleHook>();
  if (!Array.isArray(input['lifecycleHooks']) || input['lifecycleHooks'].length === 0) {
    issues.push({
      path: '$.lifecycleHooks',
      message: 'must be a non-empty array of lifecycle hook bindings',
    });
  } else {
    const bindingAllowed = new Set([
      'hook',
      'enabled',
      'failClosed',
      'timeoutMs',
      'matchTools',
      'matchOperations',
    ]);
    for (let i = 0; i < input['lifecycleHooks'].length; i += 1) {
      const p = `$.lifecycleHooks[${i}]`;
      const raw = input['lifecycleHooks'][i];
      if (!isPlainRecord(raw)) {
        issues.push({ path: p, message: 'must be a plain object' });
        continue;
      }
      assertAllowedKeys(raw, bindingAllowed, p, issues);
      const hookVal = raw['hook'];
      if (typeof hookVal !== 'string' || !LIFECYCLE_HOOK_SET.has(hookVal)) {
        issues.push({
          path: `${p}.hook`,
          message: `must be one of: ${LIFECYCLE_HOOKS.join(', ')}`,
        });
        continue;
      }
      const hook = hookVal as LifecycleHook;
      if (seenHooks.has(hook)) {
        issues.push({ path: `${p}.hook`, message: `duplicate lifecycle hook "${hook}"` });
        continue;
      }
      seenHooks.add(hook);

      const enabled = readBoolean(raw['enabled'], true, `${p}.enabled`, issues);
      const bindingFailClosed = readBoolean(raw['failClosed'], true, `${p}.failClosed`, issues);
      let timeoutMs = DEFAULT_TIMEOUT_MS;
      if (raw['timeoutMs'] !== undefined) {
        if (
          typeof raw['timeoutMs'] !== 'number' ||
          !Number.isInteger(raw['timeoutMs']) ||
          raw['timeoutMs'] < MIN_TIMEOUT_MS ||
          raw['timeoutMs'] > MAX_TIMEOUT_MS
        ) {
          issues.push({
            path: `${p}.timeoutMs`,
            message: `must be an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}`,
          });
        } else {
          timeoutMs = raw['timeoutMs'];
        }
      }
      const matchTools = readStringArray(raw['matchTools'], `${p}.matchTools`, issues, {
        maxLength: 128,
      });
      const matchOperations = readEnumArray<OperationKind>(
        raw['matchOperations'],
        OPERATION_SET,
        [],
        `${p}.matchOperations`,
        issues,
      );
      lifecycleHooks.push({
        hook,
        enabled,
        failClosed: bindingFailClosed,
        timeoutMs,
        matchTools,
        matchOperations,
      });
    }
  }

  const seenRuleIds = new Set<string>();

  // Action classes
  const actionClasses: NormalizedActionClassRule[] = [];
  if (input['actionClasses'] !== undefined) {
    if (!Array.isArray(input['actionClasses'])) {
      issues.push({ path: '$.actionClasses', message: 'must be an array' });
    } else {
      const allowed = new Set([
        'ruleId',
        'tier',
        'effect',
        'isWall',
        'rationale',
        'hint',
        'lifecycleHooks',
        'operations',
        'tools',
        'commandPatterns',
        'pathGlobs',
        'hosts',
        'emitSignals',
        'expiresAt',
        'ablateOnModelChange',
      ]);
      for (let i = 0; i < input['actionClasses'].length; i += 1) {
        const p = `$.actionClasses[${i}]`;
        const raw = input['actionClasses'][i];
        if (!isPlainRecord(raw)) {
          issues.push({ path: p, message: 'must be a plain object' });
          continue;
        }
        assertAllowedKeys(raw, allowed, p, issues);
        const ruleId = readIdentifier(raw['ruleId'], `${p}.ruleId`, issues);
        registerUniqueRuleId(ruleId, seenRuleIds, `${p}.ruleId`, issues);

        let tier: ActionClassTier = 'decision_engine';
        if (typeof raw['tier'] !== 'string' || !ACTION_TIER_SET.has(raw['tier'])) {
          issues.push({
            path: `${p}.tier`,
            message: `must be one of: ${ACTION_CLASS_TIERS.join(', ')}`,
          });
        } else {
          tier = raw['tier'] as ActionClassTier;
        }

        const isWall = readBoolean(raw['isWall'], false, `${p}.isWall`, issues);
        let effect: RuleEffect = isWall ? 'deny' : tierToDefaultEffect(tier);
        if (raw['effect'] !== undefined) {
          if (typeof raw['effect'] !== 'string' || !RULE_EFFECT_SET.has(raw['effect'])) {
            issues.push({
              path: `${p}.effect`,
              message: `must be one of: ${RULE_EFFECTS.join(', ')}`,
            });
          } else {
            effect = raw['effect'] as RuleEffect;
          }
        }
        if (isWall && effect !== 'deny') {
          issues.push({ path: `${p}.effect`, message: 'wall rules must have effect "deny"' });
        }

        const rationale = readNonEmptyString(raw['rationale'], `${p}.rationale`, issues, 1024);
        const hint = readNonEmptyString(raw['hint'], `${p}.hint`, issues, 1024);
        const ruleHooks = readEnumArray<LifecycleHook>(
          raw['lifecycleHooks'],
          LIFECYCLE_HOOK_SET,
          ['PreTool'],
          `${p}.lifecycleHooks`,
          issues,
        );
        const operations = readEnumArray<OperationKind>(
          raw['operations'],
          OPERATION_SET,
          [],
          `${p}.operations`,
          issues,
        );
        const tools = readStringArray(raw['tools'], `${p}.tools`, issues, { maxLength: 128 });
        const commandPatterns = readRegexArray(
          raw['commandPatterns'],
          `${p}.commandPatterns`,
          issues,
        );
        const pathGlobs = readStringArray(raw['pathGlobs'], `${p}.pathGlobs`, issues);
        const hosts = readHostArray(raw['hosts'], `${p}.hosts`, issues);
        const emitSignals = parseSignalEmissions(raw['emitSignals'], `${p}.emitSignals`, issues);

        if (
          tools.length === 0 &&
          commandPatterns.length === 0 &&
          pathGlobs.length === 0 &&
          hosts.length === 0 &&
          operations.length === 0
        ) {
          issues.push({
            path: p,
            message:
              'action class rule must specify at least one selector (tools, commandPatterns, pathGlobs, hosts, or operations)',
          });
        }

        let expiresAt: string | undefined;
        if (raw['expiresAt'] !== undefined) {
          const ts = readNonEmptyString(raw['expiresAt'], `${p}.expiresAt`, issues, 64);
          if (ts && !ISO_TIMESTAMP_RE.test(ts)) {
            issues.push({ path: `${p}.expiresAt`, message: 'must be an ISO-8601 timestamp' });
          } else if (isWall) {
            issues.push({ path: `${p}.expiresAt`, message: 'wall rules cannot expire' });
          } else if (ts) {
            expiresAt = ts;
          }
        }
        const ablateOnModelChange = readBoolean(
          raw['ablateOnModelChange'],
          false,
          `${p}.ablateOnModelChange`,
          issues,
        );
        if (isWall && ablateOnModelChange) {
          issues.push({
            path: `${p}.ablateOnModelChange`,
            message: 'wall rules are immune to model-change ablation',
          });
        }

        actionClasses.push({
          ruleId,
          tier,
          effect,
          isWall,
          rationale,
          hint,
          lifecycleHooks: ruleHooks,
          operations,
          tools,
          commandPatterns,
          pathGlobs,
          hosts,
          emitSignals,
          ...(expiresAt !== undefined ? { expiresAt } : {}),
          ablateOnModelChange,
        });
      }
    }
  }

  // Reversibility / reach walls
  const walls: NormalizedWallRule[] = [];
  if (input['walls'] !== undefined) {
    if (!Array.isArray(input['walls'])) {
      issues.push({ path: '$.walls', message: 'must be an array' });
    } else {
      const allowed = new Set([
        'ruleId',
        'kind',
        'isWall',
        'rationale',
        'hint',
        'patterns',
        'operations',
        'lifecycleHooks',
        'emitSignals',
      ]);
      for (let i = 0; i < input['walls'].length; i += 1) {
        const p = `$.walls[${i}]`;
        const raw = input['walls'][i];
        if (!isPlainRecord(raw)) {
          issues.push({ path: p, message: 'must be a plain object' });
          continue;
        }
        assertAllowedKeys(raw, allowed, p, issues);
        const ruleId = readIdentifier(raw['ruleId'], `${p}.ruleId`, issues);
        registerUniqueRuleId(ruleId, seenRuleIds, `${p}.ruleId`, issues);

        let kind: WallKind = 'reversibility';
        if (typeof raw['kind'] !== 'string' || !WALL_KIND_SET.has(raw['kind'])) {
          issues.push({ path: `${p}.kind`, message: `must be one of: ${WALL_KINDS.join(', ')}` });
        } else {
          kind = raw['kind'] as WallKind;
        }

        if (raw['isWall'] !== true) {
          issues.push({ path: `${p}.isWall`, message: 'wall entries must set isWall: true' });
        }
        const rationale = readNonEmptyString(raw['rationale'], `${p}.rationale`, issues, 1024);
        const hint = readNonEmptyString(raw['hint'], `${p}.hint`, issues, 1024);
        const patterns =
          kind === 'path' || kind === 'measurement' || kind === 'tool' || kind === 'host'
            ? readStringArray(raw['patterns'], `${p}.patterns`, issues, { required: true })
            : readRegexArray(raw['patterns'], `${p}.patterns`, issues, true);
        const operations = readEnumArray<OperationKind>(
          raw['operations'],
          OPERATION_SET,
          [],
          `${p}.operations`,
          issues,
        );
        const ruleHooks = readEnumArray<LifecycleHook>(
          raw['lifecycleHooks'],
          LIFECYCLE_HOOK_SET,
          ['PreTool'],
          `${p}.lifecycleHooks`,
          issues,
        );
        const emitSignals = parseSignalEmissions(raw['emitSignals'], `${p}.emitSignals`, issues);

        walls.push({
          ruleId,
          kind,
          isWall: true,
          rationale,
          hint,
          patterns,
          operations,
          lifecycleHooks: ruleHooks,
          emitSignals,
        });
      }
    }
  }

  // Blocked folders
  const blockedFolders: NormalizedBlockedFolderRule[] = [];
  if (input['blockedFolders'] !== undefined) {
    if (!Array.isArray(input['blockedFolders'])) {
      issues.push({ path: '$.blockedFolders', message: 'must be an array' });
    } else {
      const allowed = new Set([
        'ruleId',
        'glob',
        'blockRead',
        'blockWrite',
        'isWall',
        'rationale',
        'hint',
      ]);
      for (let i = 0; i < input['blockedFolders'].length; i += 1) {
        const p = `$.blockedFolders[${i}]`;
        const raw = input['blockedFolders'][i];
        if (!isPlainRecord(raw)) {
          issues.push({ path: p, message: 'must be a plain object' });
          continue;
        }
        assertAllowedKeys(raw, allowed, p, issues);
        const ruleId = readIdentifier(raw['ruleId'], `${p}.ruleId`, issues);
        registerUniqueRuleId(ruleId, seenRuleIds, `${p}.ruleId`, issues);
        const glob = readNonEmptyString(raw['glob'], `${p}.glob`, issues, 512).replaceAll(
          '\\',
          '/',
        );
        const blockRead = readBoolean(raw['blockRead'], false, `${p}.blockRead`, issues);
        const blockWrite = readBoolean(raw['blockWrite'], true, `${p}.blockWrite`, issues);
        if (!blockRead && !blockWrite) {
          issues.push({ path: p, message: 'at least one of blockRead or blockWrite must be true' });
        }
        const isWall = readBoolean(raw['isWall'], true, `${p}.isWall`, issues);
        const rationale = readNonEmptyString(raw['rationale'], `${p}.rationale`, issues, 1024);
        const hint = readNonEmptyString(raw['hint'], `${p}.hint`, issues, 1024);
        blockedFolders.push({ ruleId, glob, blockRead, blockWrite, isWall, rationale, hint });
      }
    }
  }

  // Blocked tools
  const blockedTools: NormalizedBlockedToolRule[] = [];
  if (input['blockedTools'] !== undefined) {
    if (!Array.isArray(input['blockedTools'])) {
      issues.push({ path: '$.blockedTools', message: 'must be an array' });
    } else {
      const allowed = new Set([
        'ruleId',
        'toolPattern',
        'isWall',
        'tier',
        'lifecycleHooks',
        'rationale',
        'hint',
      ]);
      for (let i = 0; i < input['blockedTools'].length; i += 1) {
        const p = `$.blockedTools[${i}]`;
        const raw = input['blockedTools'][i];
        if (!isPlainRecord(raw)) {
          issues.push({ path: p, message: 'must be a plain object' });
          continue;
        }
        assertAllowedKeys(raw, allowed, p, issues);
        const ruleId = readIdentifier(raw['ruleId'], `${p}.ruleId`, issues);
        registerUniqueRuleId(ruleId, seenRuleIds, `${p}.ruleId`, issues);
        const toolPattern = readNonEmptyString(raw['toolPattern'], `${p}.toolPattern`, issues, 128);
        const isWall = readBoolean(raw['isWall'], true, `${p}.isWall`, issues);
        let tier: ActionClassTier = 'human';
        if (raw['tier'] !== undefined) {
          if (typeof raw['tier'] !== 'string' || !ACTION_TIER_SET.has(raw['tier'])) {
            issues.push({
              path: `${p}.tier`,
              message: `must be one of: ${ACTION_CLASS_TIERS.join(', ')}`,
            });
          } else {
            tier = raw['tier'] as ActionClassTier;
          }
        }
        const ruleHooks = readEnumArray<LifecycleHook>(
          raw['lifecycleHooks'],
          LIFECYCLE_HOOK_SET,
          ['PreTool'],
          `${p}.lifecycleHooks`,
          issues,
        );
        const rationale = readNonEmptyString(raw['rationale'], `${p}.rationale`, issues, 1024);
        const hint = readNonEmptyString(raw['hint'], `${p}.hint`, issues, 1024);
        blockedTools.push({
          ruleId,
          toolPattern,
          isWall,
          tier,
          lifecycleHooks: ruleHooks,
          rationale,
          hint,
        });
      }
    }
  }

  // Blocked SQL patterns
  const blockedSqlPatterns: NormalizedBlockedSqlPatternRule[] = [];
  if (input['blockedSqlPatterns'] !== undefined) {
    if (!Array.isArray(input['blockedSqlPatterns'])) {
      issues.push({ path: '$.blockedSqlPatterns', message: 'must be an array' });
    } else {
      const allowed = new Set([
        'ruleId',
        'pattern',
        'caseInsensitive',
        'isWall',
        'rationale',
        'hint',
        'emitSignals',
      ]);
      for (let i = 0; i < input['blockedSqlPatterns'].length; i += 1) {
        const p = `$.blockedSqlPatterns[${i}]`;
        const raw = input['blockedSqlPatterns'][i];
        if (!isPlainRecord(raw)) {
          issues.push({ path: p, message: 'must be a plain object' });
          continue;
        }
        assertAllowedKeys(raw, allowed, p, issues);
        const ruleId = readIdentifier(raw['ruleId'], `${p}.ruleId`, issues);
        registerUniqueRuleId(ruleId, seenRuleIds, `${p}.ruleId`, issues);
        const pattern = validateRegexPattern(
          readNonEmptyString(raw['pattern'], `${p}.pattern`, issues, MAX_REGEX_LENGTH),
          `${p}.pattern`,
          issues,
        );
        const caseInsensitive = readBoolean(
          raw['caseInsensitive'],
          true,
          `${p}.caseInsensitive`,
          issues,
        );
        const isWall = readBoolean(raw['isWall'], true, `${p}.isWall`, issues);
        const rationale = readNonEmptyString(raw['rationale'], `${p}.rationale`, issues, 1024);
        const hint = readNonEmptyString(raw['hint'], `${p}.hint`, issues, 1024);
        const emitSignals = parseSignalEmissions(raw['emitSignals'], `${p}.emitSignals`, issues);
        blockedSqlPatterns.push({
          ruleId,
          pattern,
          caseInsensitive,
          isWall,
          rationale,
          hint,
          emitSignals,
        });
      }
    }
  }
  if (blockCoreDml && !seenRuleIds.has('wall.sql.core_dml')) {
    for (const builtin of createDefaultCoreDmlSqlRules()) {
      seenRuleIds.add(builtin.ruleId);
      blockedSqlPatterns.push({
        ruleId: builtin.ruleId,
        pattern: builtin.pattern,
        caseInsensitive: builtin.caseInsensitive ?? true,
        isWall: builtin.isWall ?? true,
        rationale: builtin.rationale,
        hint: builtin.hint,
        emitSignals: (builtin.emitSignals ?? []).map((sig) => ({
          code: sig.code,
          severity: sig.severity ?? 'error',
          ...(sig.recoverability !== undefined ? { recoverability: sig.recoverability } : {}),
          details: sig.details ?? {},
        })),
      });
    }
  }

  // Protected measurement / evaluator / wall paths
  const protectedPaths: NormalizedProtectedPathRule[] = [];
  if (input['protectedPaths'] !== undefined) {
    if (!Array.isArray(input['protectedPaths'])) {
      issues.push({ path: '$.protectedPaths', message: 'must be an array' });
    } else {
      const allowed = new Set([
        'ruleId',
        'category',
        'glob',
        'blockRead',
        'isWall',
        'rationale',
        'hint',
      ]);
      for (let i = 0; i < input['protectedPaths'].length; i += 1) {
        const p = `$.protectedPaths[${i}]`;
        const raw = input['protectedPaths'][i];
        if (!isPlainRecord(raw)) {
          issues.push({ path: p, message: 'must be a plain object' });
          continue;
        }
        assertAllowedKeys(raw, allowed, p, issues);
        const ruleId = readIdentifier(raw['ruleId'], `${p}.ruleId`, issues);
        registerUniqueRuleId(ruleId, seenRuleIds, `${p}.ruleId`, issues);
        let category: ProtectedPathCategory = 'wall';
        if (typeof raw['category'] !== 'string' || !PROTECTED_CATEGORY_SET.has(raw['category'])) {
          issues.push({
            path: `${p}.category`,
            message: `must be one of: ${PROTECTED_PATH_CATEGORIES.join(', ')}`,
          });
        } else {
          category = raw['category'] as ProtectedPathCategory;
        }
        const glob = readNonEmptyString(raw['glob'], `${p}.glob`, issues, 512).replaceAll(
          '\\',
          '/',
        );
        const blockRead = readBoolean(raw['blockRead'], false, `${p}.blockRead`, issues);
        if (raw['isWall'] !== true) {
          issues.push({
            path: `${p}.isWall`,
            message: 'protectedPaths entries must set isWall: true',
          });
        }
        const rationale = readNonEmptyString(raw['rationale'], `${p}.rationale`, issues, 1024);
        const hint = readNonEmptyString(raw['hint'], `${p}.hint`, issues, 1024);
        protectedPaths.push({
          ruleId,
          category,
          glob,
          blockRead,
          isWall: true,
          rationale,
          hint,
        });
      }
    }
  }

  // Host policy
  let hosts: NormalizedHostPolicySpec = {
    trustedHosts: [],
    aiModelHosts: [],
    blockedHosts: [],
    unknownHostTier: 'decision_engine',
    unknownHostHint:
      'Outbound access to an unlisted host requires decision-engine or human approval.',
    blockedHostHint: 'Outbound access to this host is blocked by a reach wall.',
  };
  if (input['hosts'] !== undefined) {
    if (!isPlainRecord(input['hosts'])) {
      issues.push({ path: '$.hosts', message: 'must be a plain object' });
    } else {
      const raw = input['hosts'];
      const allowed = new Set([
        'trustedHosts',
        'aiModelHosts',
        'blockedHosts',
        'unknownHostTier',
        'unknownHostHint',
        'blockedHostHint',
      ]);
      assertAllowedKeys(raw, allowed, '$.hosts', issues);
      const trustedHosts = readHostArray(raw['trustedHosts'], '$.hosts.trustedHosts', issues);
      const aiModelHosts = readHostArray(raw['aiModelHosts'], '$.hosts.aiModelHosts', issues);
      const blockedHosts = readHostArray(raw['blockedHosts'], '$.hosts.blockedHosts', issues);
      let unknownHostTier: ActionClassTier | 'deny' = 'decision_engine';
      if (raw['unknownHostTier'] !== undefined) {
        const val = raw['unknownHostTier'];
        if (typeof val !== 'string' || (val !== 'deny' && !ACTION_TIER_SET.has(val))) {
          issues.push({
            path: '$.hosts.unknownHostTier',
            message: `must be one of: ${[...ACTION_CLASS_TIERS, 'deny'].join(', ')}`,
          });
        } else {
          unknownHostTier = val as ActionClassTier | 'deny';
        }
      }
      const unknownHostHint =
        raw['unknownHostHint'] === undefined
          ? hosts.unknownHostHint
          : readNonEmptyString(raw['unknownHostHint'], '$.hosts.unknownHostHint', issues, 512);
      const blockedHostHint =
        raw['blockedHostHint'] === undefined
          ? hosts.blockedHostHint
          : readNonEmptyString(raw['blockedHostHint'], '$.hosts.blockedHostHint', issues, 512);
      hosts = {
        trustedHosts,
        aiModelHosts,
        blockedHosts,
        unknownHostTier,
        unknownHostHint,
        blockedHostHint,
      };
    }
  }

  // Module SemanticContract signals
  const semanticContracts: NormalizedSemanticContractSignalRule[] = [];
  if (input['semanticContracts'] !== undefined) {
    if (!Array.isArray(input['semanticContracts'])) {
      issues.push({ path: '$.semanticContracts', message: 'must be an array' });
    } else {
      const allowed = new Set([
        'moduleKey',
        'modelKey',
        'modelVersion',
        'contractSha256',
        'constraintId',
        'ruleId',
        'enforcementExportKey',
        'validationQueryExportKey',
        'matchPathGlobs',
        'matchSqlPatterns',
        'matchCommandPatterns',
        'hint',
        'signalCode',
      ]);
      for (let i = 0; i < input['semanticContracts'].length; i += 1) {
        const p = `$.semanticContracts[${i}]`;
        const raw = input['semanticContracts'][i];
        if (!isPlainRecord(raw)) {
          issues.push({ path: p, message: 'must be a plain object' });
          continue;
        }
        assertAllowedKeys(raw, allowed, p, issues);
        const moduleKey = readIdentifier(raw['moduleKey'], `${p}.moduleKey`, issues);
        const modelKey =
          raw['modelKey'] === undefined
            ? undefined
            : readIdentifier(raw['modelKey'], `${p}.modelKey`, issues);
        const modelVersion =
          raw['modelVersion'] === undefined
            ? undefined
            : readNonEmptyString(raw['modelVersion'], `${p}.modelVersion`, issues, 64);
        let contractSha256: string | undefined;
        if (raw['contractSha256'] !== undefined) {
          const digest = readNonEmptyString(
            raw['contractSha256'],
            `${p}.contractSha256`,
            issues,
            64,
          );
          if (digest && !SHA256_RE.test(digest)) {
            issues.push({
              path: `${p}.contractSha256`,
              message: 'must be a 64-character lowercase SHA-256 hex string',
            });
          } else if (digest) {
            contractSha256 = digest;
          }
        }
        const constraintId = readIdentifier(raw['constraintId'], `${p}.constraintId`, issues);
        const ruleId = readIdentifier(raw['ruleId'], `${p}.ruleId`, issues);
        registerUniqueRuleId(ruleId, seenRuleIds, `${p}.ruleId`, issues);
        const enforcementExportKey = readIdentifier(
          raw['enforcementExportKey'],
          `${p}.enforcementExportKey`,
          issues,
        );
        const validationQueryExportKey =
          raw['validationQueryExportKey'] === undefined
            ? undefined
            : readIdentifier(
                raw['validationQueryExportKey'],
                `${p}.validationQueryExportKey`,
                issues,
              );
        const matchPathGlobs = readStringArray(
          raw['matchPathGlobs'],
          `${p}.matchPathGlobs`,
          issues,
        ).map((g) => g.replaceAll('\\', '/'));
        const matchSqlPatterns = readRegexArray(
          raw['matchSqlPatterns'],
          `${p}.matchSqlPatterns`,
          issues,
        );
        const matchCommandPatterns = readRegexArray(
          raw['matchCommandPatterns'],
          `${p}.matchCommandPatterns`,
          issues,
        );
        const hint = readNonEmptyString(raw['hint'], `${p}.hint`, issues, 1024);
        const signalCode =
          raw['signalCode'] === undefined
            ? 'coding.hook_feedback'
            : readNonEmptyString(raw['signalCode'], `${p}.signalCode`, issues, 96);
        if (signalCode && !SIGNAL_CODE_RE.test(signalCode)) {
          issues.push({
            path: `${p}.signalCode`,
            message: 'must match [a-z][a-z0-9._-]{1,95}',
          });
        }
        semanticContracts.push({
          moduleKey,
          ...(modelKey !== undefined ? { modelKey } : {}),
          ...(modelVersion !== undefined ? { modelVersion } : {}),
          ...(contractSha256 !== undefined ? { contractSha256 } : {}),
          constraintId,
          ruleId,
          enforcementExportKey,
          ...(validationQueryExportKey !== undefined ? { validationQueryExportKey } : {}),
          matchPathGlobs,
          matchSqlPatterns,
          matchCommandPatterns,
          hint,
          signalCode,
        });
      }
    }
  }

  if (issues.length > 0) {
    throw new HookSpecValidationError(issues);
  }

  // Canonicalize lifecycle hook order by declaration order in LIFECYCLE_HOOKS
  const hookOrder = new Map<LifecycleHook, number>(LIFECYCLE_HOOKS.map((hook, idx) => [hook, idx]));
  lifecycleHooks.sort((a, b) => (hookOrder.get(a.hook) ?? 0) - (hookOrder.get(b.hook) ?? 0));

  return {
    schemaVersion: HOOK_SPEC_SCHEMA_VERSION,
    specId,
    description,
    defaultTier,
    failClosed,
    protectGitHooksAndConfig,
    blockCoreDml,
    lifecycleHooks,
    actionClasses,
    walls,
    blockedFolders,
    blockedTools,
    blockedSqlPatterns,
    protectedPaths,
    hosts,
    semanticContracts,
  };
}

/**
 * Compute the deterministic SHA-256 `hook_spec_digest` for `config_fingerprint` attribution.
 */
export function computeHookSpecDigest(spec: HookSpec | NormalizedHookSpec): string {
  const normalized = validateHookSpec(spec);
  return sha256Hex(canonicalJson(normalized));
}
