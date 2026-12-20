import { describe, expect, it } from 'vitest';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/index.ts';
import {
  InstallationCompatibilityError,
  assertInstallationsProtected,
  compareVersions,
  evaluateInstallationCompatibility,
  type InstallationRecord,
  type ProposedCohort,
} from '../../packages/db-core/src/index.ts';

const cohort: ProposedCohort = {
  schema: { floor: '20260101000000', ceiling: '20260301000000' },
  api: { floor: '0.0.9', ceiling: '0.1.0' },
  sdk: { floor: '1/0.1.8', ceiling: '1/0.1.12' },
};

const inst = (
  installationId: string,
  schema?: string | null,
  api?: string | null,
  sdk?: string | null,
  status: 'active' | 'retired' = 'active',
): InstallationRecord => ({ installationId, status, declared: { schema, api, sdk } });

const nine: InstallationRecord[] = [
  inst('i1-at-ceiling', '20260301000000', '0.1.0', '1/0.1.12'),
  inst('i2-at-floor', '20260101000000', '0.0.9', '1/0.1.8'),
  inst('i3-older-mid', '20260201000000', '0.0.10', '1/0.1.10'),
  inst('i4-schema-below', '20251231235959', '0.1.0', '1/0.1.12'),
  inst('i5-sdk-ahead', '20260301000000', '0.1.0', '1/0.1.13'),
  inst('i6-api-missing', '20260215000000', undefined, '1/0.1.10'),
  inst('i7-retired', '20240101000000', '0.0.1', '1/0.0.1', 'retired'),
  inst('i8-two-blockers', '20260301000000', '0.0.8', '1/0.2.0'),
  inst('i9-unparseable', 'latest', '0.1.0', '1/0.1.12'),
];

describe('installation compatibility evaluator', () => {
  it('classifies a mixed nine-installation fixture with exact reasons', () => {
    const report = evaluateInstallationCompatibility({ installations: nine }, cohort);
    expect(report.compatible).toEqual(['i1-at-ceiling', 'i2-at-floor', 'i3-older-mid']);
    expect(report.blocked).toEqual(['i4-schema-below', 'i5-sdk-ahead', 'i8-two-blockers']);
    expect(report.unknown).toEqual(['i6-api-missing', 'i9-unparseable']);
    expect(report.retiredSkipped).toEqual(['i7-retired']);
    expect(report.allowed).toBe(false);
    expect(Object.keys(report.evidence)).toHaveLength(8);

    expect(report.evidence['i4-schema-below']).toMatchObject({
      outcome: 'blocked',
      actions: ['tested-bridge-or-staged-upgrade'],
      reasons: [
        {
          surface: 'schema',
          code: 'below-floor',
          declared: '20251231235959',
          floor: '20260101000000',
        },
      ],
    });
    expect(report.evidence['i5-sdk-ahead']).toMatchObject({
      actions: ['hold-cohort-ceiling'],
      reasons: [
        { surface: 'sdk', code: 'above-ceiling', declared: '1/0.1.13', ceiling: '1/0.1.12' },
      ],
    });
    expect(report.evidence['i8-two-blockers']?.reasons.map((r) => [r.surface, r.code])).toEqual([
      ['api', 'below-floor'],
      ['sdk', 'above-ceiling'],
    ]);
    expect(report.evidence['i6-api-missing']).toMatchObject({
      outcome: 'unknown',
      reasons: [{ surface: 'api', code: 'missing-declaration' }],
      actions: ['collect-declaration'],
    });
    expect(report.evidence['i9-unparseable']?.reasons[0]).toMatchObject({
      surface: 'schema',
      code: 'unparseable-version',
      declared: 'latest',
    });
    expect(report.evidence['i3-older-mid']?.actions).toEqual(['preserve']);
  });

  it('treats floor and ceiling as inclusive and one step outside as blocked', () => {
    const outside = [
      inst('below', '20251231235959', '0.0.9', '1/0.1.8'),
      inst('above', '20260301000001', '0.0.9', '1/0.1.8'),
    ];
    const report = evaluateInstallationCompatibility({ installations: outside }, cohort);
    expect(report.blocked).toEqual(['below', 'above']);
    expect(
      evaluateInstallationCompatibility(
        { installations: [inst('edge', '20260101000000', '0.1.0', '1/0.1.8')] },
        cohort,
      ).compatible,
    ).toEqual(['edge']);
  });

  it('reports missing, blank and null declarations as unknown, never compatible', () => {
    const report = evaluateInstallationCompatibility(
      {
        installations: [
          { installationId: 'none', status: 'active' },
          inst('blank', '20260201000000', '  ', '1/0.1.10'),
          inst('null', null, '0.1.0', '1/0.1.10'),
        ],
      },
      cohort,
    );
    expect(report.unknown).toEqual(['none', 'blank', 'null']);
    expect(report.evidence['none']?.reasons.map((r) => r.code)).toEqual([
      'missing-declaration',
      'missing-declaration',
      'missing-declaration',
    ]);
    expect(report.evidence['blank']?.reasons[0]?.code).toBe('blank-declaration');
  });

  it('keeps a blocked outcome when another surface is also unknown', () => {
    const report = evaluateInstallationCompatibility(
      { installations: [inst('mixed', '20250101000000', undefined, '1/0.1.10')] },
      cohort,
    );
    expect(report.evidence['mixed']).toMatchObject({ outcome: 'blocked' });
    expect(report.evidence['mixed']?.actions).toEqual([
      'tested-bridge-or-staged-upgrade',
      'collect-declaration',
    ]);
  });

  it('ignores retired entries entirely, even with incompatible versions', () => {
    const report = evaluateInstallationCompatibility(
      { installations: [inst('gone', '1', '9.9.9', '9/9', 'retired')] },
      cohort,
    );
    expect(report).toMatchObject({ allowed: true, retiredSkipped: ['gone'], installations: [] });
  });

  it('marks an incomplete inventory and refuses to allow the cohort', () => {
    const report = evaluateInstallationCompatibility(
      {
        installations: [nine[0]!],
        expectedInstallationIds: ['i1-at-ceiling', 'ghost'],
      },
      cohort,
    );
    expect(report.inventoryComplete).toBe(false);
    expect(report.unknown).toEqual(['ghost']);
    expect(report.evidence['ghost']?.reasons[0]?.code).toBe('missing-from-inventory');
    expect(report.allowed).toBe(false);
  });

  it('never silently raises a ceiling', () => {
    const raised: ProposedCohort = { ...cohort, sdk: { floor: '1/0.1.8', ceiling: '1/0.1.13' } };
    const fleet = { installations: [nine[0]!] };
    const silent = evaluateInstallationCompatibility(fleet, raised, { previousCohort: cohort });
    expect(silent.allowed).toBe(false);
    expect(silent.ceilingViolations).toEqual([
      { surface: 'sdk', previousCeiling: '1/0.1.12', proposedCeiling: '1/0.1.13' },
    ]);
    expect(
      evaluateInstallationCompatibility(fleet, raised, {
        previousCohort: cohort,
        approvedCeilingRaises: ['sdk'],
      }).allowed,
    ).toBe(true);
    // lowering or holding a ceiling is not a raise
    const held = evaluateInstallationCompatibility(fleet, cohort, { previousCohort: cohort });
    expect(held.ceilingViolations).toEqual([]);
  });

  it('does not mutate the cohort or the inventory', () => {
    const cohortCopy = structuredClone(cohort);
    const nineCopy = structuredClone(nine);
    evaluateInstallationCompatibility({ installations: nine }, cohort);
    expect(cohort).toEqual(cohortCopy);
    expect(nine).toEqual(nineCopy);
  });

  it('enforcement point throws with the full report for any blocker', () => {
    expect(() => assertInstallationsProtected({ installations: nine }, cohort)).toThrow(
      InstallationCompatibilityError,
    );
    const ok = assertInstallationsProtected({ installations: nine.slice(0, 3) }, cohort);
    expect(ok.allowed).toBe(true);
    try {
      assertInstallationsProtected({ installations: nine }, cohort);
    } catch (error) {
      expect((error as InstallationCompatibilityError).report.blocked).toHaveLength(3);
    }
  });

  it.each([
    ['schema', '20260301000000..'],
    ['schema', '.20260301000000'],
    ['schema', '20260301000000___operator_bootstrap'],
    ['schema', '9007199254740993'],
    ['api', '0..1.0'],
    ['api', '0.1.0.'],
    ['api', '0.1.0-invalid'],
    ['api', '0.1.0_invalid'],
    ['sdk', '1//0.1.12'],
    ['sdk', '/1/0.1.12'],
    ['sdk', '1/0.1.12/'],
    ['sdk', '1/0.1.12_invalid'],
  ] as const)(
    'rejects malformed %s declaration %s instead of preserving it',
    (surface, version) => {
      const record = structuredClone(nine[0]!);
      record.declared![surface] = version;
      const inventory = { installations: [record] };
      const report = evaluateInstallationCompatibility(inventory, cohort);
      expect(report.allowed).toBe(false);
      expect(report.evidence[record.installationId]).toMatchObject({
        outcome: 'unknown',
        reasons: [{ surface, code: 'unparseable-version', declared: version }],
        actions: ['collect-declaration'],
      });
      expect(() => assertInstallationsProtected(inventory, cohort)).toThrow(
        InstallationCompatibilityError,
      );
      expect(compareVersions(version, version)).toBeUndefined();
      expect(compareVersions(version, cohort[surface].ceiling)).toBeUndefined();
      expect(compareVersions(cohort[surface].ceiling, version)).toBeUndefined();
    },
  );

  it.each(['floor', 'ceiling'] as const)('fails closed for a malformed cohort %s', (bound) => {
    const malformed = structuredClone(cohort);
    malformed.api[bound] = '0..1.0';
    const report = evaluateInstallationCompatibility({ installations: [nine[0]!] }, malformed);
    expect(report.allowed).toBe(false);
    expect(report.evidence[nine[0]!.installationId]).toMatchObject({
      outcome: 'unknown',
      reasons: [{ surface: 'api', code: 'unparseable-version' }],
    });
  });

  it.each([
    ['schema', '20260301000000.0'],
    ['api', '0/1.0'],
    ['sdk', '1.0.1.12'],
  ] as const)(
    'rejects wrong-surface %s syntax in declarations and bounds: %s',
    (surface, version) => {
      const record = structuredClone(nine[0]!);
      record.declared![surface] = version;
      expect(evaluateInstallationCompatibility({ installations: [record] }, cohort)).toMatchObject({
        allowed: false,
        unknown: [record.installationId],
        installations: [{ reasons: [{ surface, code: 'unparseable-version' }] }],
      });
      expect(() => assertInstallationsProtected({ installations: [record] }, cohort)).toThrow(
        InstallationCompatibilityError,
      );
      for (const bound of ['floor', 'ceiling'] as const) {
        const malformed = structuredClone(cohort);
        malformed[surface][bound] = version;
        const inventory = { installations: [nine[0]!] };
        const report = evaluateInstallationCompatibility(inventory, malformed);
        expect(report.allowed).toBe(false);
        expect(report.evidence[nine[0]!.installationId]).toMatchObject({
          outcome: 'unknown',
          reasons: [{ surface, code: 'unparseable-version' }],
        });
        expect(() => assertInstallationsProtected(inventory, malformed)).toThrow(
          InstallationCompatibilityError,
        );
      }
    },
  );

  it('accepts current manifest versions and retains named migration and numeric ordering semantics', () => {
    const { schema, api, sdk } = RELEASE_MANIFEST.components;
    const current: ProposedCohort = {
      schema: { floor: schema, ceiling: schema },
      api: { floor: api, ceiling: api },
      sdk: { floor: sdk, ceiling: sdk },
    };
    const report = assertInstallationsProtected(
      { installations: [inst('current-manifest', schema, api, sdk)] },
      current,
    );
    expect(report.compatible).toEqual(['current-manifest']);
    expect(compareVersions('000217__operator_bootstrap', '000217')).toBe(0);
    expect(compareVersions(schema, RELEASE_MANIFEST.core.minRequiredVersion)).toBe(0);
    expect(compareVersions('1/0.1.9', '1/0.1.10')).toBe(-1);
    expect(compareVersions('1.11', '1.9')).toBe(1);
  });

  it('orders versions numerically per segment and rejects unorderable input', () => {
    expect(compareVersions('0.1.9', '0.1.10')).toBe(-1);
    expect(compareVersions('20260301000000_operator_bootstrap', '20260301000000')).toBe(0);
    expect(compareVersions('1/0.1.12', '1/0.1.12')).toBe(0);
    expect(compareVersions('latest', '1.0.0')).toBeUndefined();
  });
});
