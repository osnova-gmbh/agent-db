/**
 * Installation compatibility evaluator (Platform upgrade Task 8).
 *
 * Evaluates every active AgentDB installation against a proposed schema / API /
 * SDK cohort. Pure and side-effect free: it never edits a cohort, so a ceiling
 * can only ever be raised by an explicit, reviewed cohort change.
 *
 * Component keys follow `ComponentKey` and the manifest's version formats:
 * numeric or named migration schemas, dotted API versions and protocol/SDK versions.
 * Blank or missing declarations are never treated as a match.
 */
import type { ComponentKey } from './evaluate.js';

export const COHORT_SURFACES = ['schema', 'api', 'sdk'] as const satisfies readonly ComponentKey[];
export type CohortSurface = (typeof COHORT_SURFACES)[number];

/** Inclusive bounds. `floor` and `ceiling` themselves are supported. */
export type SurfaceRange = { floor: string; ceiling: string };
export type ProposedCohort = Record<CohortSurface, SurfaceRange>;

export type InstallationRecord = {
  installationId: string;
  status: 'active' | 'retired';
  /** Component versions the installation declares. Absent/blank => unknown. */
  declared?: Partial<Record<CohortSurface, string | null | undefined>>;
};

export type InstallationInventory = {
  installations: readonly InstallationRecord[];
  /** Ids the operator expects to exist; any not listed makes the inventory incomplete. */
  expectedInstallationIds?: readonly string[];
};

export type InstallationReasonCode =
  | 'below-floor'
  | 'above-ceiling'
  | 'missing-declaration'
  | 'blank-declaration'
  | 'unparseable-version'
  | 'missing-from-inventory';

export type InstallationReason = {
  surface?: CohortSurface;
  code: InstallationReasonCode;
  declared?: string;
  floor?: string;
  ceiling?: string;
  detail: string;
};

export type InstallationAction =
  | 'preserve'
  | 'tested-bridge-or-staged-upgrade'
  | 'hold-cohort-ceiling'
  | 'collect-declaration';

export type InstallationVerdict = {
  installationId: string;
  outcome: 'compatible' | 'blocked' | 'unknown';
  reasons: InstallationReason[];
  actions: InstallationAction[];
};

export type CeilingViolation = {
  surface: CohortSurface;
  previousCeiling: string;
  proposedCeiling: string;
};

export type InstallationCompatibilityReport = {
  /** True only when nothing blocks the proposed cohort from being published. */
  allowed: boolean;
  inventoryComplete: boolean;
  installations: InstallationVerdict[];
  /** installationId -> verdict, the evidence mapping for integration. */
  evidence: Record<string, InstallationVerdict>;
  compatible: string[];
  blocked: string[];
  unknown: string[];
  retiredSkipped: string[];
  ceilingViolations: CeilingViolation[];
};

export type EvaluateInstallationOptions = {
  /** Currently published cohort; used to detect silent ceiling raises. */
  previousCohort?: ProposedCohort;
  /** Surfaces whose ceiling raise was explicitly approved. */
  approvedCeilingRaises?: readonly CohortSurface[];
};

/** Parse complete numeric, SDK and named migration versions without repairing malformed input. */
function parseSegments(version: string): number[] | undefined {
  const value = version.trim();
  // Manifest schema versions may carry a migration name; API/SDK suffixes are not migration names.
  const migration = /^(\d+)_{1,2}[A-Za-z][A-Za-z0-9_]*$/.exec(value);
  const numericVersion = migration?.[1] ?? value;
  if (!/^(?:\d+(?:\.\d+)*|\d+\/\d+(?:\.\d+)*)$/.test(numericVersion)) return undefined;
  const numeric = numericVersion.split(/[./]/).map(Number);
  return numeric.every(Number.isSafeInteger) ? numeric : undefined;
}

export function compareVersions(a: string, b: string): number | undefined {
  const pa = parseSegments(a);
  const pb = parseSegments(b);
  if (!pa || !pb) return undefined;
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

const SURFACE_VERSION_PATTERNS: Record<CohortSurface, RegExp> = {
  schema: /^\d+(?:_{1,2}[A-Za-z][A-Za-z0-9_]*)?$/,
  api: /^\d+(?:\.\d+)*$/,
  sdk: /^\d+\/\d+(?:\.\d+)*$/,
};

function compareSurfaceVersions(surface: CohortSurface, a: string, b: string): number | undefined {
  const pattern = SURFACE_VERSION_PATTERNS[surface];
  if (!pattern.test(a.trim()) || !pattern.test(b.trim())) return undefined;
  return compareVersions(a, b);
}

function evaluateOne(record: InstallationRecord, cohort: ProposedCohort): InstallationVerdict {
  const reasons: InstallationReason[] = [];
  for (const surface of COHORT_SURFACES) {
    const { floor, ceiling } = cohort[surface];
    const raw = record.declared?.[surface];
    if (raw === undefined || raw === null) {
      reasons.push({
        surface,
        code: 'missing-declaration',
        floor,
        ceiling,
        detail: `${surface} version is not declared`,
      });
      continue;
    }
    if (raw.trim().length === 0) {
      reasons.push({
        surface,
        code: 'blank-declaration',
        declared: raw,
        floor,
        ceiling,
        detail: `${surface} version is blank`,
      });
      continue;
    }
    const low = compareSurfaceVersions(surface, raw, floor);
    const high = compareSurfaceVersions(surface, raw, ceiling);
    if (low === undefined || high === undefined) {
      reasons.push({
        surface,
        code: 'unparseable-version',
        declared: raw,
        floor,
        ceiling,
        detail: `${surface} version "${raw}" cannot be ordered against ${floor}..${ceiling}`,
      });
    } else if (low < 0) {
      reasons.push({
        surface,
        code: 'below-floor',
        declared: raw,
        floor,
        ceiling,
        detail: `${surface} ${raw} is below the supported floor ${floor}`,
      });
    } else if (high > 0) {
      reasons.push({
        surface,
        code: 'above-ceiling',
        declared: raw,
        floor,
        ceiling,
        detail: `${surface} ${raw} is above the cohort ceiling ${ceiling}`,
      });
    }
  }

  const blocking = reasons.some((r) => r.code === 'below-floor' || r.code === 'above-ceiling');
  const outcome = blocking ? 'blocked' : reasons.length > 0 ? 'unknown' : 'compatible';
  const actions: InstallationAction[] = [];
  if (outcome === 'compatible') actions.push('preserve');
  if (reasons.some((r) => r.code === 'below-floor'))
    actions.push('tested-bridge-or-staged-upgrade');
  if (reasons.some((r) => r.code === 'above-ceiling')) actions.push('hold-cohort-ceiling');
  if (reasons.some((r) => !['below-floor', 'above-ceiling'].includes(r.code))) {
    actions.push('collect-declaration');
  }
  return { installationId: record.installationId, outcome, reasons, actions };
}

export function evaluateInstallationCompatibility(
  inventory: InstallationInventory,
  cohort: ProposedCohort,
  options: EvaluateInstallationOptions = {},
): InstallationCompatibilityReport {
  const verdicts: InstallationVerdict[] = [];
  const retiredSkipped: string[] = [];
  const seen = new Set<string>();
  for (const record of inventory.installations) {
    seen.add(record.installationId);
    if (record.status === 'retired') {
      retiredSkipped.push(record.installationId);
      continue;
    }
    verdicts.push(evaluateOne(record, cohort));
  }

  const missing = (inventory.expectedInstallationIds ?? []).filter((id) => !seen.has(id));
  for (const id of missing) {
    verdicts.push({
      installationId: id,
      outcome: 'unknown',
      reasons: [
        {
          code: 'missing-from-inventory',
          detail: `installation ${id} is expected but absent from the inventory`,
        },
      ],
      actions: ['collect-declaration'],
    });
  }

  const ceilingViolations: CeilingViolation[] = [];
  if (options.previousCohort) {
    const approved = new Set(options.approvedCeilingRaises ?? []);
    for (const surface of COHORT_SURFACES) {
      const previous = options.previousCohort[surface].ceiling;
      const proposed = cohort[surface].ceiling;
      const cmp = compareSurfaceVersions(surface, proposed, previous);
      if ((cmp === undefined && proposed !== previous) || (cmp !== undefined && cmp > 0)) {
        if (!approved.has(surface)) {
          ceilingViolations.push({
            surface,
            previousCeiling: previous,
            proposedCeiling: proposed,
          });
        }
      }
    }
  }

  const ids = (outcome: InstallationVerdict['outcome']): string[] =>
    verdicts.filter((v) => v.outcome === outcome).map((v) => v.installationId);
  const inventoryComplete = missing.length === 0;
  const blocked = ids('blocked');
  const unknown = ids('unknown');
  return {
    allowed:
      inventoryComplete &&
      blocked.length === 0 &&
      unknown.length === 0 &&
      ceilingViolations.length === 0,
    inventoryComplete,
    installations: verdicts,
    evidence: Object.fromEntries(verdicts.map((v) => [v.installationId, v])),
    compatible: ids('compatible'),
    blocked,
    unknown,
    retiredSkipped,
    ceilingViolations,
  };
}

export class InstallationCompatibilityError extends Error {
  constructor(readonly report: InstallationCompatibilityReport) {
    super(
      `Proposed cohort is not safe for installed fleet: blocked=[${report.blocked.join(',')}] ` +
        `unknown=[${report.unknown.join(',')}] ceilingViolations=${report.ceilingViolations.length}`,
    );
    this.name = 'InstallationCompatibilityError';
  }
}

/**
 * Enforcement point: call before publishing, pinning or rolling out a cohort
 * (release-cohort / upgrade gate). Throws unless every active installation is
 * compatible, the inventory is complete, and no ceiling was raised unapproved.
 */
export function assertInstallationsProtected(
  inventory: InstallationInventory,
  cohort: ProposedCohort,
  options: EvaluateInstallationOptions = {},
): InstallationCompatibilityReport {
  const report = evaluateInstallationCompatibility(inventory, cohort, options);
  if (!report.allowed) throw new InstallationCompatibilityError(report);
  return report;
}
