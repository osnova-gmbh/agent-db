import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Gucs,
  type Row,
  admin,
  admission,
  admit,
  artifact,
  asAdmin,
  asMember,
  call,
  claim,
  hash,
  ids,
  inTx,
  queueRow,
  settle,
  sha,
  startIntakeDatabase,
  stopIntakeDatabase,
  tenantCtx,
} from './intake-queue.helpers.ts';

/**
 * Intake on the single queue (migration 20261218000500): a processing item is the root
 * `kind = 'intake'` row of core.queue. Covers idempotent admission on (tenant_id, source_id,
 * external_key), settle (retry, review hold, park, dead letter, completion), hold, release,
 * handoff as an installation_id update, requeue, import, reads, mailbox sources and the #480
 * rule (managed rows change only through the managed commands) on PostgreSQL 17.
 */

beforeAll(async () => {
  await startIntakeDatabase('55451', 'processing-items');
}, 300_000);

afterAll(async () => {
  await stopIntakeDatabase();
});

describe('intake on core.queue (PostgreSQL 17)', () => {
  it('admits intake rows idempotently on (tenant_id, source_id, external_key)', async () => {
    const body = await admission('admit-content');
    const item = await admit(asAdmin, body, 'admit-1');
    expect(item).toMatchObject({
      kind: 'intake',
      state: 'ready',
      namespace: 'intake.test',
      contentSha256: body['contentSha256'],
      externalKey: body['contentSha256'],
      definitionId: ids.defA,
      installationId: ids.instA,
      attempts: 0,
      maxAttempts: 3,
      retryDelaySeconds: 30,
      generation: 1,
      version: 1,
    });
    expect(item['runId']).toBeUndefined();
    expect(await admit(asAdmin, body, 'admit-1')).toEqual(item);
    expect((await admit(asAdmin, body, 'admit-2'))['processingId']).toBe(item['processingId']);
    await expect(admit(asAdmin, { ...body, maxAttempts: 4 }, 'admit-3')).rejects.toThrow(
      /^idempotency_conflict$/,
    );
    const rows = await admin(
      `SELECT count(*)::int AS n FROM core.queue WHERE tenant_id = $1 AND kind = 'intake'
          AND source_id = $2 AND external_key = $3`,
      [ids.tenant, item['sourceId'], body['contentSha256']],
    );
    expect(rows.rows[0]?.n).toBe(1);
    await expect(
      admit(asAdmin, await admission('no-route', { installationId: randomUUID() })),
    ).rejects.toThrow(/^route_not_found$/);

    // Reads: get, lookup, batch; another member and another tenant see nothing.
    const id = String(item['processingId']);
    expect(
      await call(asAdmin, 'core.get_processing_item($1::jsonb)', [{ processingId: id }]),
    ).toEqual(item);
    expect(
      await call(asAdmin, 'core.lookup_processing_item($1::jsonb)', [
        { namespace: 'intake.test', contentSha256: body['contentSha256'] },
      ]),
    ).toEqual(item);
    await expect(
      call(asMember, 'core.get_processing_item($1::jsonb)', [{ processingId: id }]),
    ).rejects.toThrow(/^not_found$/);
    await expect(
      call(tenantCtx(ids.admin, ids.otherTenant), 'core.get_processing_item($1::jsonb)', [
        { processingId: id },
      ]),
    ).rejects.toThrow(/^not_found$/);
    const missing = randomUUID();
    const batch = await call(asAdmin, 'core.get_processing_batch($1::jsonb)', [
      { tenantId: ids.tenant, processingIds: [id, missing] },
    ]);
    expect(batch['items']).toEqual([
      { processingId: id, status: 'available', processing: item, run: null },
      { processingId: missing, status: 'unavailable', processing: null, run: null },
    ]);
  });

  it('binds the source upload at admission, for its uploader or a tenant administrator (#547 C-1)', async () => {
    const binding = async (artifactId: string) =>
      (
        await admin('SELECT run_id, work_item_id FROM core.artifacts WHERE artifact_id = $1', [
          artifactId,
        ])
      ).rows[0];
    // A member cannot have another principal's private upload processed: it stays unbound.
    const others = await admission('admin-private-upload');
    await expect(admit(asMember, others)).rejects.toThrow(/^not_found$/);
    expect(await binding(String(others['sourceArtifactId']))).toEqual({
      run_id: null,
      work_item_id: null,
    });
    // The uploader's own admission binds the upload to the new work item in the same command.
    const own = await artifact('member-upload', ids.member);
    const body = await admission('unused', {
      sourceArtifactId: own.artifactId,
      contentSha256: own.sha256,
    });
    const item = await admit(asMember, body);
    const id = String(item['processingId']);
    expect(await binding(own.artifactId)).toEqual({ run_id: null, work_item_id: id });
    // A bound upload is never bound again, not even for a tenant administrator.
    await expect(admit(asAdmin, { ...body, namespace: 'intake.other' })).rejects.toThrow(
      /^not_found$/,
    );
    // A tenant administrator admits an unbound upload of another member.
    const shared = await artifact('member-shared-upload', ids.member);
    const byAdmin = await admit(
      asAdmin,
      await admission('unused', {
        sourceArtifactId: shared.artifactId,
        contentSha256: shared.sha256,
      }),
    );
    expect(await binding(shared.artifactId)).toEqual({
      run_id: null,
      work_item_id: byAdmin['processingId'],
    });
    // The claim that creates the run binds the upload to the run as well.
    await claim(id);
    const row = await queueRow(id);
    expect(await binding(own.artifactId)).toEqual({ run_id: row['run_id'], work_item_id: id });
  });

  it('changes managed intake rows only through the managed commands (#480)', async () => {
    const item = await admit(asAdmin, await admission('managed-content'));
    const id = String(item['processingId']);
    await expect(
      inTx(asAdmin, (c) => c.query(`UPDATE core.queue SET priority = 1 WHERE item_id = $1`, [id])),
    ).rejects.toThrow(/^permission_denied$/);
    await expect(
      inTx(asAdmin, (c) =>
        c.query(`UPDATE core.queue SET state = 'held', hold_reason = 'x' WHERE item_id = $1`, [id]),
      ),
    ).rejects.toThrow(/^permission_denied$/);
    await expect(
      inTx(asAdmin, (c) =>
        c.query(
          `INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, state)
           VALUES ($1, $2, $3, $4, 'intake', 'ready')`,
          [ids.tenant, randomUUID(), ids.defA, ids.instA],
        ),
      ),
    ).rejects.toThrow(/^permission_denied$/);
    // Another member of the tenant is not shown the item by hold, release or handoff.
    await expect(
      call(asMember, 'core.cmd_hold_processing_item($1, $2, $3)', [ids.tenant, id, 'x']),
    ).rejects.toThrow(/^not_found$/);
    await expect(
      call(asMember, 'core.cmd_release_processing_item($1, $2)', [ids.tenant, id]),
    ).rejects.toThrow(/^not_found$/);
    await expect(
      call(asMember, 'core.cmd_handoff_processing_item($1, $2)', [ids.tenant, id]),
    ).rejects.toThrow(/^not_found$/);
    expect(await queueRow(id)).toMatchObject({ state: 'ready', generation: 1, priority: 100 });
  });

  it('holds and releases with state held and hold_reason', async () => {
    const item = await admit(asAdmin, await admission('hold-content'));
    const id = String(item['processingId']);
    await expect(
      call(asAdmin, 'core.cmd_hold_processing_item($1, $2, $3)', [ids.tenant, id, '  ']),
    ).rejects.toThrow(/^validation_failed$/);
    const held = await call(asAdmin, 'core.cmd_hold_processing_item($1, $2, $3)', [
      ids.tenant,
      id,
      'vendor dispute',
    ]);
    expect(held).toMatchObject({
      state: 'held',
      holdReason: 'vendor dispute',
      heldByPrincipalId: ids.admin,
    });
    expect(await queueRow(id)).toMatchObject({ state: 'held', hold_reason: 'vendor dispute' });
    // A held row is not claimable: the claim index holds only `ready` rows.
    await expect(
      call(asAdmin, 'core.cmd_hold_processing_item($1, $2, $3)', [ids.tenant, id, 'again']),
    ).rejects.toThrow(/^invalid_transition$/);
    const released = await call(asAdmin, 'core.cmd_release_processing_item($1, $2)', [
      ids.tenant,
      id,
    ]);
    expect(released).toMatchObject({ state: 'ready', releasedByPrincipalId: ids.admin });
    expect(released['holdReason']).toBeUndefined();
    expect(await queueRow(id)).toMatchObject({ state: 'ready', hold_reason: null });
    await expect(
      call(asAdmin, 'core.cmd_release_processing_item($1, $2)', [ids.tenant, id]),
    ).rejects.toThrow(/^invalid_transition$/);
    await expect(
      call(asAdmin, 'core.cmd_hold_processing_item($1, $2, $3)', [ids.otherTenant, id, 'x']),
    ).rejects.toThrow(/^permission_denied$/);
  });

  it('hands off unclaimed rows by an installation_id update', async () => {
    const item = await admit(asAdmin, await admission('handoff-content'));
    const id = String(item['processingId']);
    await expect(
      call(asAdmin, 'core.cmd_handoff_processing_item($1, $2, NULL, $3)', [ids.tenant, id, 7]),
    ).rejects.toThrow(/^version_conflict$/);
    // The successor installation takes over the definition's active deployment; the
    // superseded one is retired (v2 has no 'retained' lifecycle).
    const successor = async (from: string[], to: string[]) => {
      await admin(
        `UPDATE core.agent_deployments SET lifecycle = 'retired' WHERE deployment_id = $1`,
        [from[0]],
      );
      await admin(
        `UPDATE core.agent_installations SET lifecycle = 'retired' WHERE installation_id = $1`,
        [from[1]],
      );
      await admin(
        `UPDATE core.agent_installations SET lifecycle = 'active' WHERE installation_id = $1`,
        [to[1]],
      );
      await admin(
        `UPDATE core.agent_deployments SET lifecycle = 'active' WHERE deployment_id = $1`,
        [to[0]],
      );
    };
    await successor([ids.depA, ids.instA], [ids.depA2, ids.instA2]);
    try {
      const handed = await call(asAdmin, 'core.cmd_handoff_processing_item($1, $2, NULL, $3)', [
        ids.tenant,
        id,
        1,
      ]);
      expect(handed).toMatchObject({
        processingId: id,
        state: 'ready',
        definitionId: ids.defA,
        installationId: ids.instA2,
        generation: 1,
      });
      const moved = await call(asAdmin, 'core.cmd_handoff_processing_item($1, $2, $3)', [
        ids.tenant,
        id,
        ids.defB,
      ]);
      expect(moved).toMatchObject({ definitionId: ids.defB, installationId: ids.instB });
      expect(await queueRow(id)).toMatchObject({
        item_id: id,
        definition_id: ids.defB,
        installation_id: ids.instB,
        state: 'ready',
      });
      // A held row is unclaimed and may be handed off; release keeps the active installation.
      await call(asAdmin, 'core.cmd_hold_processing_item($1, $2, $3)', [ids.tenant, id, 'move']);
      expect(
        await call(asAdmin, 'core.cmd_handoff_processing_item($1, $2, $3)', [
          ids.tenant,
          id,
          ids.defA,
        ]),
      ).toMatchObject({ state: 'held', installationId: ids.instA2 });
      expect(
        await call(asAdmin, 'core.cmd_release_processing_item($1, $2)', [ids.tenant, id]),
      ).toMatchObject({ state: 'ready', installationId: ids.instA2 });
      await expect(
        call(asAdmin, 'core.cmd_handoff_processing_item($1, $2, $3)', [
          ids.tenant,
          id,
          randomUUID(),
        ]),
      ).rejects.toThrow(/^not_found$/);
      // A claimed row is not handed off.
      await claim(id);
      await expect(
        call(asAdmin, 'core.cmd_handoff_processing_item($1, $2)', [ids.tenant, id]),
      ).rejects.toThrow(/^invalid_transition$/);
      await expect(
        call(asAdmin, 'core.cmd_hold_processing_item($1, $2, $3)', [ids.tenant, id, 'busy']),
      ).rejects.toThrow(/^invalid_transition$/);
    } finally {
      await successor([ids.depA2, ids.instA2], [ids.depA, ids.instA]);
    }
  });

  it('settles attempts: retry, review hold, requeue and completion', async () => {
    const item = await admit(asAdmin, await admission('settle-content'));
    const id = String(item['processingId']);
    const first = await claim(id);
    const claimed = await queueRow(id);
    expect(claimed).toMatchObject({ state: 'claimed', attempt_count: 1 });
    expect(claimed['run_id']).toEqual(expect.any(String));
    const run = await admin('SELECT * FROM core.runs WHERE run_id = $1', [claimed['run_id']]);
    expect(run.rows[0]).toMatchObject({
      installation_id: ids.instA,
      definition_id: ids.defA,
      version_id: ids.versionA,
    });
    expect(run.rows[0]?.input).toMatchObject({ artifactId: item['sourceArtifactId'] });

    await expect(settle({ ...first, generation: 9 }, 'retry', 'transient')).rejects.toThrow(
      /^stale_attempt$/,
    );
    const retried = await settle(first, 'retry', 'transient');
    expect(retried).toMatchObject({
      state: 'ready',
      attempts: 1,
      generation: 2,
      reasonCode: 'transient',
      runId: claimed['run_id'],
    });
    expect(Date.parse(String(retried['availableAt']))).toBeGreaterThan(Date.now() + 20_000);
    await expect(settle(first, 'completed', 'late')).rejects.toThrow(/^stale_attempt$/);

    await admin(`UPDATE core.queue SET available_at = clock_timestamp() WHERE item_id = $1`, [id]);
    const second = await claim(id);
    expect(second.generation).toBe(2);
    const review = await settle(second, 'review_required', 'needs_review');
    expect(review).toMatchObject({ state: 'held', holdReason: 'needs_review', attempts: 2 });
    await expect(
      call(asAdmin, 'core.cmd_requeue_processing_item($1::jsonb, $2, $3)', [
        { processingId: id, expectedVersion: 1, reasonCode: 'reviewed' },
        'requeue-stale',
        hash('requeue-stale'),
      ]),
    ).rejects.toThrow(/^version_conflict$/);
    await expect(
      call(asMember, 'core.cmd_requeue_processing_item($1::jsonb, $2, $3)', [
        { processingId: id, expectedVersion: 2, reasonCode: 'reviewed' },
        'requeue-member',
        hash('requeue-member'),
      ]),
    ).rejects.toThrow(/^not_found$/);
    const requeued = await call(asAdmin, 'core.cmd_requeue_processing_item($1::jsonb, $2, $3)', [
      { processingId: id, expectedVersion: 2, reasonCode: 'reviewed' },
      'requeue-1',
      hash('requeue-1'),
    ]);
    expect(requeued).toMatchObject({
      state: 'ready',
      attempts: 0,
      generation: 3,
      reasonCode: 'reviewed',
    });
    expect(requeued['holdReason']).toBeUndefined();
    await expect(
      call(asAdmin, 'core.cmd_requeue_processing_item($1::jsonb, $2, $3)', [
        { processingId: id, expectedVersion: 3, reasonCode: 'again' },
        'requeue-2',
        hash('requeue-2'),
      ]),
    ).rejects.toThrow(/^invalid_transition$/);

    const third = await claim(id);
    const paused = await settle(third, 'paused', 'awaiting_input');
    expect(paused).toMatchObject({ state: 'parked', attempts: 0 });
    const resumed = await call(asAdmin, 'core.cmd_requeue_processing_item($1::jsonb, $2, $3)', [
      { processingId: id, expectedVersion: 3, reasonCode: 'input_arrived' },
      'requeue-3',
      hash('requeue-3'),
    ]);
    expect(resumed).toMatchObject({ state: 'ready', generation: 4 });
    const fourth = await claim(id);
    const done = await settle(fourth, 'completed', 'ok');
    expect(done).toMatchObject({ state: 'done', generation: 4 });
    const finished = await admin('SELECT lifecycle, output FROM core.runs WHERE run_id = $1', [
      claimed['run_id'],
    ]);
    expect(finished.rows[0]).toMatchObject({
      lifecycle: 'succeeded',
      output: { artifactId: done['resultArtifactId'] },
    });
    const events = await admin(
      `SELECT count(*)::int AS n FROM core.events WHERE tenant_id = $1
          AND event_type = 'processing.outcome' AND payload->>'processingId' = $2`,
      [ids.tenant, id],
    );
    expect(events.rows[0]?.n).toBe(4);
  });

  it('moves an exhausted intake row to dead without blocking the next row', async () => {
    const poison = await admit(asAdmin, await admission('poison-content', { maxAttempts: 1 }));
    const next = await admit(asAdmin, await admission('next-content'));
    const attempt = await claim(String(poison['processingId']));
    const dead = await settle(attempt, 'retry', 'poison_payload');
    expect(dead).toMatchObject({ state: 'dead', deadReason: 'attempts_exhausted', attempts: 1 });
    expect(dead['deadAt']).toEqual(expect.any(String));
    const lettered = await admin(
      `SELECT count(*)::int AS n FROM core.events WHERE tenant_id = $1
          AND event_type = 'queue.dead_lettered' AND payload->>'itemId' = $2`,
      [ids.tenant, poison['processingId']],
    );
    expect(lettered.rows[0]?.n).toBe(1);
    expect(await queueRow(String(next['processingId']))).toMatchObject({ state: 'ready' });
    await expect(
      call(asAdmin, 'core.cmd_requeue_processing_item($1::jsonb, $2, $3)', [
        { processingId: poison['processingId'], expectedVersion: 1, reasonCode: 'x' },
        'requeue-dead',
        hash('requeue-dead'),
      ]),
    ).rejects.toThrow(/^invalid_transition$/);
  });

  it('imports a terminal legacy outcome only for a tenant administrator', async () => {
    const result = await artifact('legacy-result');
    const body = {
      state: 'completed',
      legacyId: 'legacy-1',
      reasonCode: 'imported',
      attempts: 2,
      resultArtifactId: result.artifactId,
      admission: await admission('legacy-content'),
    };
    const run = (gucs: Gucs, key: string, input: Row = body) =>
      call(gucs, 'core.cmd_import_processing_item($1::jsonb, $2, $3)', [
        input,
        key,
        hash(JSON.stringify(input)),
      ]);
    await expect(run(asMember, 'import-member')).rejects.toThrow(/^permission_denied$/);
    const imported = await run(asAdmin, 'import-1');
    expect(imported).toMatchObject({
      state: 'done',
      attempts: 2,
      reasonCode: 'imported',
      resultArtifactId: result.artifactId,
    });
    expect(await run(asAdmin, 'import-1')).toEqual(imported);
    await expect(run(asAdmin, 'import-2', { ...body, legacyId: 'legacy-2' })).rejects.toThrow(
      /^idempotency_conflict$/,
    );
    const started = await admit(asAdmin, await admission('started-content'));
    await claim(String(started['processingId']));
    await expect(
      run(asAdmin, 'import-3', {
        ...body,
        legacyId: 'legacy-3',
        admission: {
          namespace: 'intake.test',
          sourceArtifactId: started['sourceArtifactId'],
          contentSha256: started['contentSha256'],
          configurationSha256: sha('configuration-v1'),
          maxAttempts: 3,
          retryDelaySeconds: 30,
        },
      }),
    ).rejects.toThrow(/^invalid_transition$/);
  });

  it('routes mailbox sources to their definition', async () => {
    const register = (gucs: Gucs, body: Row, key = randomUUID()) =>
      call(gucs, 'core.cmd_register_mailbox_source($1::jsonb, $2, $3)', [
        body,
        key,
        hash(JSON.stringify(body)),
      ]);
    await expect(
      register(asMember, { source: 'mail:ap@example.test', definitionId: ids.defB }),
    ).rejects.toThrow(/^permission_denied$/);
    const source = await register(asAdmin, {
      source: 'mail:ap@example.test',
      definitionId: ids.defB,
    });
    expect(source).toMatchObject({ definitionId: ids.defB, status: 'active' });
    const columns = await admin(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'core' AND table_name = 'mailbox_queue_sources'`,
    );
    const names = columns.rows.map((r) => String(r.column_name));
    expect(names).toContain('definition_id');
    expect(names.some((name) => name.startsWith('queue'))).toBe(false);

    const body = await admission('mail-content', {
      sourceId: source['sourceId'],
      definitionId: undefined,
    });
    const item = await admit(asAdmin, body);
    expect(item).toMatchObject({
      sourceId: source['sourceId'],
      definitionId: ids.defB,
      installationId: ids.instB,
      kind: 'intake',
    });
    expect(
      await call(asAdmin, 'core.lookup_processing_item($1::jsonb)', [
        { sourceId: source['sourceId'], contentSha256: body['contentSha256'] },
      ]),
    ).toEqual(item);
    // The same content from another source is another intake, of its own upload: the upload
    // the first intake bound is never bound to a second one (#547 C-2).
    await expect(
      admit(asAdmin, { ...body, sourceId: undefined, definitionId: ids.defA }),
    ).rejects.toThrow(/^not_found$/);
    const copy = await artifact('mail-content');
    const namespaced = await admit(asAdmin, {
      ...body,
      sourceArtifactId: copy.artifactId,
      sourceId: undefined,
      definitionId: ids.defA,
    });
    expect(namespaced['processingId']).not.toBe(item['processingId']);
    await register(asAdmin, {
      source: 'mail:ap@example.test',
      definitionId: ids.defB,
      status: 'paused',
    });
    await expect(
      admit(
        asAdmin,
        await admission('paused-mail', { sourceId: source['sourceId'], definitionId: undefined }),
      ),
    ).rejects.toThrow(/^invalid_transition$/);
  });
});
