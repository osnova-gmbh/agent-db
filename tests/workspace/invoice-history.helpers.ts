import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect } from 'vitest';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { settingsValues } from './governance-settings.fixture.ts';

type HistoricalFinancialSnapshot = {
  eventIds: string[];
  linkIds: string[];
  events: pg.QueryResultRow[];
  links: pg.QueryResultRow[];
  financial: pg.QueryResultRow[];
  eventLinks: pg.QueryResultRow[];
};

/** Populate a real legacy booking before configuring the installation's settings history. */
export async function populateHistoricalInvoiceHistory(options: {
  stack: GovernanceStack;
  config: pg.ClientConfig;
  source: Awaited<ReturnType<typeof finalizeArtifactViaApi>>;
  active: { attemptId: string; generation: number; runId: string; token: string };
  processingId: unknown;
  schemaName: string;
}): Promise<{
  actionId: string;
  providerAttemptId: string;
  manifest: Awaited<ReturnType<typeof finalizeArtifactViaApi>>;
  receipt: Awaited<ReturnType<typeof finalizeArtifactViaApi>>;
}> {
  const { stack, config, source, active, schemaName } = options;
  const tenant = stack.ids['tenantA']!;
  async function historicalWorkerCommand(sql: string, values: unknown[]): Promise<pg.QueryResult> {
    const writer = new pg.Client(config);
    await writer.connect();
    try {
      await writer.query('BEGIN');
      await writer.query('SET ROLE agentdb_owner');
      await writer.query('SELECT core.begin_request($1,NULL,$2,$3,$4,$5)', [
        'worker',
        stack.ids['worker1'],
        randomUUID(),
        randomUUID(),
        active.attemptId,
      ]);
      const result = await writer.query(sql, values);
      await writer.query('COMMIT');
      return result;
    } catch (error) {
      await writer.query('ROLLBACK');
      const failure = error as { message?: string; detail?: string; where?: string };
      throw new Error(`${failure.message}; ${failure.detail}; ${failure.where}`);
    } finally {
      await writer.end();
    }
  }
  // The current HTTP boundary targets schema178. Exercise schema167's supported
  // fenced command, as the existing historical projection proof already does.
  const executionId = randomUUID();
  const execution = await historicalWorkerCommand(
    'SELECT core.cmd_start_execution($1,$2,$3) AS execution',
    [executionId, active.attemptId, active.generation],
  );
  expect(execution.rows[0]?.['execution']).toMatchObject({
    executionId,
    attemptId: active.attemptId,
    lifecycle: 'running',
  });
  const actionId = randomUUID();
  const manifestJson = JSON.stringify({
    schema: 'invoice.action.v1',
    plan: {
      tenant_id: tenant,
      operation: 'voucher_assignment',
      source: { content_hash: source.sha256 },
      provider: { lexware_organization_id: 'historical-organization' },
      bank_account_id: 'historical-account',
      voucher: { voucher_id: 'historical-voucher' },
      transaction: { transaction_id: 'historical-transaction' },
      assignment_amount: '125.00',
      assignment_currency: 'EUR',
    },
  });
  const manifest = await finalizeArtifactViaApi(stack, manifestJson, randomUUID(), {
    mediaType: 'application/json',
  });
  const receiptJson = JSON.stringify({
    schema: 'invoice.provider-result.v1',
    action_id: actionId,
    operation: 'voucher_assignment',
    input_sha256: manifest.sha256,
    result: {
      action_state: 'succeeded',
      dry_run: false,
      read_back: {
        voucher_id: 'historical-voucher',
        transaction_id: 'historical-transaction',
        assigned_amount: '125.00',
        assigned_currency: 'EUR',
        source: 'isolated-historical-provider',
      },
    },
  });
  const receipt = await finalizeArtifactViaApi(stack, receiptJson, randomUUID(), {
    mediaType: 'application/json',
  });
  for (const artifact of [manifest, receipt]) {
    await stack.ownerQuery(
      "INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES($1,$2,$3,$4,'evidence')",
      [tenant, randomUUID(), artifact.artifactId, active.runId],
    );
  }
  await stack.ownerQuery(
    "INSERT INTO core.provider_operations(provider,operation,idempotent,has_status_lookup) VALUES('lexware','voucher_assignment',false,true) ON CONFLICT DO NOTHING",
  );
  await stack.ownerQuery(
    "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'action.execute','{}')",
    [tenant, stack.ids['worker1']],
  );
  // Schema167 supported an unconfigured installation's canonical action preparation.
  // Configure the retained settings only after its historical booking, without bypassing a guard.
  const prepared = await historicalWorkerCommand(
    "SELECT core.cmd_prepare_action($1,'lexware','historical-provider','voucher_assignment',$2,$3,NULL,$4,NULL,$5,$6,$7,$8,'[]'::jsonb) AS action",
    [
      actionId,
      randomUUID(),
      manifest.sha256,
      executionId,
      active.generation,
      randomUUID(),
      createHash('sha256').update(manifestJson).digest(),
      manifest.artifactId,
    ],
  );
  expect(prepared.rows[0]?.['action']).toMatchObject({ actionId, lifecycle: 'prepared' });
  // The same isolated provider-response fixture mechanism as the existing package proof.
  await stack.ownerQuery(
    "UPDATE core.actions SET lifecycle='succeeded' WHERE tenant_id=$1 AND action_id=$2",
    [tenant, actionId],
  );
  const providerAttemptId = randomUUID();
  await stack.ownerQuery(
    "INSERT INTO core.action_attempts(tenant_id,attempt_id,action_id,generation,kind,lifecycle,outcome) VALUES($1,$2,$3,1,'dispatch','succeeded','applied')",
    [tenant, providerAttemptId, actionId],
  );
  await stack.ownerQuery('INSERT INTO core.action_evidence_artifacts VALUES($1,$2,$3,$4)', [
    tenant,
    actionId,
    providerAttemptId,
    receipt.artifactId,
  ]);
  const document = await stack.ownerQuery(
    `SELECT invoice_id FROM ${schemaName}.invoice_documents WHERE processing_id=$1`,
    [options.processingId],
  );
  const booking = {
    attemptId: active.attemptId,
    generation: active.generation,
    invoiceId: document.rows[0]?.['invoice_id'],
    expectedVersion: 1,
    actionId,
    evidenceArtifactId: receipt.artifactId,
    provider: 'lexware',
    organizationId: 'historical-organization',
    accountId: 'historical-account',
    transactionId: 'historical-transaction',
    voucherId: 'historical-voucher',
    amount: '125.00',
    currency: 'EUR',
    manifestJson,
    receiptJson,
  };
  const booked = await historicalWorkerCommand(
    'SELECT core.cmd_verify_invoice_booking($1,$2,$3) AS invoice',
    [booking, randomUUID(), createHash('sha256').update(JSON.stringify(booking)).digest()],
  );
  expect(booked.rows[0]?.['invoice']).toMatchObject({
    status: 'booked',
    version: 2,
    booking: {
      actionId,
      providerAttemptId,
      evidenceArtifactId: receipt.artifactId,
      evidenceSha256: receipt.sha256,
      amount: '125.0000',
    },
  });
  const values = settingsValues(stack);
  values.discovery.namespace = 'historical-invoice';
  for (const expectedVersion of [0, 1]) {
    values.discovery.poll_interval_seconds = expectedVersion === 0 ? 300 : 600;
    const configured = (await stack.tenantCommand(
      stack.ids['a2-mailbox-admin']!,
      tenant,
      'agent.settings.put',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        schemaKey: 'invoice.processor.v1',
        expectedVersion,
        values,
      },
    )) as Record<string, unknown>;
    expect(Number(configured['version'])).toBe(expectedVersion + 1);
  }
  return { actionId, providerAttemptId, manifest, receipt };
}

/** Original row identities delimit the comparison: adoption may append valid audit/evidence rows. */
export async function historicalFinancialSnapshot(
  stack: GovernanceStack,
  schemaName: string,
  original?: { eventIds: string[]; linkIds: string[] },
): Promise<HistoricalFinancialSnapshot> {
  const tenant = stack.ids['tenantA']!;
  const events = await stack.ownerQuery(
    'SELECT event_id,to_jsonb(e) AS row FROM core.events e WHERE tenant_id=$1 AND ($2::uuid[] IS NULL OR event_id=ANY($2)) ORDER BY event_id',
    [tenant, original?.eventIds ?? null],
  );
  const links = await stack.ownerQuery(
    'SELECT link_id,to_jsonb(l) AS row FROM core.artifact_links l WHERE tenant_id=$1 AND ($2::uuid[] IS NULL OR link_id=ANY($2)) ORDER BY link_id',
    [tenant, original?.linkIds ?? null],
  );
  const rows = await stack.ownerQuery(
    `SELECT
      (SELECT jsonb_agg(to_jsonb(m) ORDER BY invoice_id) FROM ${schemaName}.invoice_matches m) AS bookings,
      (SELECT jsonb_agg(to_jsonb(s) ORDER BY installation_id,settings_key) FROM core.agent_settings s WHERE tenant_id=$1) AS settings,
      (SELECT jsonb_agg(to_jsonb(v) ORDER BY settings_version_id) FROM core.agent_settings_versions v WHERE tenant_id=$1) AS revisions,
      (SELECT jsonb_agg(to_jsonb(a) ORDER BY action_id) FROM core.actions a WHERE tenant_id=$1) AS actions,
      (SELECT jsonb_agg(to_jsonb(a) ORDER BY attempt_id) FROM core.action_attempts a WHERE tenant_id=$1) AS provider_attempts,
      (SELECT jsonb_agg(to_jsonb(e) ORDER BY action_id,attempt_id,artifact_id) FROM core.action_evidence_artifacts e WHERE tenant_id=$1) AS provider_evidence,
      (SELECT jsonb_agg(to_jsonb(a) ORDER BY artifact_id) FROM core.artifacts a WHERE tenant_id=$1) AS artifacts`,
    [tenant],
  );
  const eventLinks = await stack.ownerQuery(
    `SELECT
      (SELECT jsonb_agg(to_jsonb(o) ORDER BY event_id,object_id,role_name) FROM core.event_objects o WHERE tenant_id=$1 AND event_id=ANY($2::uuid[])) AS objects,
      (SELECT jsonb_agg(to_jsonb(s) ORDER BY stream_id,position) FROM core.event_stream_entries s WHERE tenant_id=$1 AND event_id=ANY($2::uuid[])) AS streams`,
    [tenant, events.rows.map((row) => String(row['event_id']))],
  );
  return {
    eventIds: events.rows.map((row) => String(row['event_id'])),
    linkIds: links.rows.map((row) => String(row['link_id'])),
    events: events.rows,
    links: links.rows,
    financial: rows.rows,
    eventLinks: eventLinks.rows,
  };
}
