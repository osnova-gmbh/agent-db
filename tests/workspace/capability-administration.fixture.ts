/** Explicitly invoked host fixture, separate from the backend assertion suite. */
import { writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  startCapabilityAdministration,
  seedClaimInstallation,
  seedClaimModule,
} from './capability-administration.helpers.ts';
import {
  seedEffectArtifact,
  seedEffectEvent,
  seedEffectReader,
  seedEffectSettingsModule,
} from './effect-grant.helpers.ts';

it('serves a disposable canonical grant API until the CLI pilot finishes', async () => {
  const handoff = process.env['COGIT_GRANT_FIXTURE_HANDOFF'];
  if (!handoff)
    throw new Error('COGIT_GRANT_FIXTURE_HANDOFF must select a new fixture handoff path');
  if (existsSync(handoff) || existsSync(handoff + '.stop'))
    throw new Error('Fixture handoff must be fresh');
  const fixture = await startCapabilityAdministration();
  try {
    const target = await seedClaimInstallation(fixture);
    const moduleKey = await seedClaimModule(fixture, target.installationId);
    const memberPrincipalId = await seedEffectReader(fixture);
    const objectId = await seedEffectArtifact(fixture);
    const siblingObjectId = await seedEffectArtifact(fixture);
    const visibleEventId = await seedEffectEvent(fixture, objectId, 'internal');
    const restrictedEventId = await seedEffectEvent(fixture, objectId, 'restricted');
    await seedEffectSettingsModule(fixture, target.installationId);
    const compatibility = await fixture.observer.query(
      'SELECT core.claim_release_compatibility() AS value',
    );
    await writeFile(
      handoff,
      JSON.stringify({
        endpoint: fixture.endpoint,
        tenantId: fixture.tenantId,
        principalId: target.principalId,
        installationId: target.installationId,
        token: fixture.token,
        moduleKey,
        // Synthetic fixture identity supports scripted integration only, never IdP/model proof.
        memberToken: 'cam',
        memberPrincipalId,
        objectId,
        siblingObjectId,
        visibleEventId,
        restrictedEventId,
        settingsKey: 'effect-settings',
        settingsSchemaKey: 'fixture.effect-settings.v1',
        releaseCompatibility: compatibility.rows[0].value,
      }),
      { flag: 'wx' },
    );
    const deadline = Date.now() + 30 * 60_000;
    while (!existsSync(handoff + '.stop') && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 500));
    expect(
      existsSync(handoff + '.stop'),
      'CLI pilot must signal completion before fixture timeout',
    ).toBe(true);
  } finally {
    await fixture.stop();
  }
});
