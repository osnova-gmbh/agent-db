import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import pg from 'pg';
import { applyModule } from '../../packages/deployment/src/index.ts';
import { assertObjectContracts } from '../../packages/deployment/src/modules/object-types.ts';
import {
  loadModuleBundle,
  manifestDigest,
  parseModuleManifest,
  type ModuleBundle,
  type ModuleManifest,
} from '../../packages/module-kit/src/index.ts';
import type { GovernanceStack } from './governance-postgres.helpers.ts';

type ApprovedBundle = { path: string; bundle: ModuleBundle };

async function modifiedBundle(
  original: ApprovedBundle,
  change: (manifest: ModuleManifest) => void,
  run: (directory: string, artifactSha256: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'agentdb-release-negative-'));
  try {
    await cp(original.path, directory, { recursive: true });
    const manifest = structuredClone(original.bundle.manifest);
    change(manifest);
    parseModuleManifest(manifest);
    await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest));
    await run(directory, manifestDigest(manifest));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function rejectUnapprovedFirstArtifacts(
  stack: GovernanceStack,
  current: ApprovedBundle,
): Promise<void> {
  const config = { ...stack.apiConnection, user: 'agentdb_migrator' };
  await expect(
    applyModule(
      config,
      {
        tenantId: stack.ids.tenantA,
        bundlePath: current.path,
        approvedArtifactSha256: current.bundle.artifactSha256,
      },
      [],
      { principalId: '11111111-1111-1111-1111-111111111111' },
    ),
  ).rejects.toThrow('permission_denied');
  const variants: Array<(manifest: ModuleManifest) => void> = [
    (manifest) => {
      manifest.version = '1.1.2';
    },
    (manifest) => {
      manifest.platform.maxSchema = 201;
    },
    (manifest) => {
      manifest.resources[0]!.key = 'invoice-documents-unreviewed';
    },
  ];
  for (const change of variants) {
    await modifiedBundle(current, change, async (directory, artifactSha256) => {
      await expect(
        applyModule(
          config,
          {
            tenantId: stack.ids.tenantA,
            bundlePath: directory,
            approvedArtifactSha256: artifactSha256,
          },
          [{ moduleKey: 'cogit.invoice', artifactSha256 }],
          { principalId: '11111111-1111-1111-1111-111111111111' },
        ),
      ).rejects.toMatchObject({ code: 'validation_failed', detail: 'object type collision' });
    });
  }
  expect(
    (
      await stack.ownerQuery('SELECT 1 FROM core.tenant_modules WHERE tenant_id=$1', [
        stack.ids.tenantA,
      ])
    ).rows,
  ).toEqual([]);
}

/** Last proof in an owned disposable database: hostile catalog state must fail closed. */
export async function rejectMalformedStoredSeed(
  stack: GovernanceStack,
  current: ApprovedBundle,
): Promise<void> {
  const config = { ...stack.apiConnection, user: 'agentdb_migrator' };
  await modifiedBundle(
    current,
    (manifest) => {
      manifest.version = '1.1.2';
      manifest.upgradeFrom.push('1.1.1');
    },
    async (directory, artifactSha256) => {
      const request = {
        tenantId: stack.ids.tenantA,
        bundlePath: directory,
        approvedArtifactSha256: artifactSha256,
      };
      const approval = [{ moduleKey: 'cogit.invoice', artifactSha256 }];
      const future = await loadModuleBundle(directory, artifactSha256);
      const client = new pg.Client(config);
      await client.connect();
      try {
        await client.query('SET ROLE agentdb_owner');
        // Actual PG validator proves the trusted new seed permits a compatible future release.
        expect(await assertObjectContracts(client, future)).toMatchObject({
          reused: false,
          missing: new Set(),
        });
      } finally {
        await client.end();
      }
      await stack.ownerQuery(
        `INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,approved_by)
        VALUES('cogit.invoice','1.0.0',$1,'{}',$2)`,
        [
          '3d1e2e428dd9048110d47a11d13df81bd433d9ae588656831aae2c12cbb6c648',
          stack.ids['a2-mailbox-admin'],
        ],
      );
      await expect(
        applyModule(config, request, approval, {
          principalId: '11111111-1111-1111-1111-111111111111',
        }),
      ).rejects.toMatchObject({
        code: 'validation_failed',
        detail: 'object type collision',
      });
    },
  );
  expect(
    (
      await stack.ownerQuery(
        "SELECT version,artifact_sha256 FROM core.tenant_modules WHERE tenant_id=$1 AND module_key='cogit.invoice'",
        [stack.ids.tenantA],
      )
    ).rows,
  ).toEqual([{ version: '1.1.1', artifact_sha256: current.bundle.artifactSha256 }]);
}
