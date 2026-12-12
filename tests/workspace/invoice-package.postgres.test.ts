import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyModule, initializeApplication } from '../../packages/deployment/src/index.ts';
import { manifestDigest, parseModuleManifest } from '../../packages/module-kit/src/index.ts';
import {
  startGovernanceStack,
  migrateGovernanceFixture,
  installWorkerBindingFixtureStub,
  dropWorkerBindingFixtureStub,
  type GovernanceStack,
} from './governance-postgres.helpers.ts';
import {
  settingsValues,
  financialFacts,
  financialResult,
  financialManifest,
} from './governance-settings.fixture.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { claimHistorical199AndParse as claimAndParse } from './historical-claim.helpers.ts';
import { rfc8785 } from '../../packages/contracts/src/events.ts';
import { proveSharedInvoiceIdentity } from './invoice-sharing.helpers.ts';
import { proveCrossTenantInvoiceFence } from './invoice-tenant-fence.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import {
  historicalFinancialSnapshot,
  populateHistoricalInvoiceHistory,
} from './invoice-history.helpers.ts';

// Immutable test-only release fixture. An extracted approved wheel may override it.
const historicalBundlePath = fileURLToPath(
  new URL('./fixtures/invoice-package/bundle', import.meta.url),
);
const bundlePath = process.env['AGENTDB_INVOICE_MODULE_DIRECTORY'] ?? historicalBundlePath;
const suffix = randomUUID().slice(0, 8);
let stack: GovernanceStack;
let config: pg.ClientConfig;
let digest: string;
let schemaName: string;
let snapshot: Record<string, unknown>;
const refs = [
  ['query', 'settings.snapshot', 'invoice.settings.snapshot.v1'],
  ['query', 'documents.lookup', 'invoice.documents.lookup.v1'],
  ['command', 'documents.observe', 'invoice.documents.observe.v1'],
  ['command', 'booking.verify', 'invoice.booking.verify.v1'],
].map(([kind, key, contractId]) => ({
  kind,
  key,
  export_version: '1.0.0',
  contract_id: contractId,
}));

describe('immutable schema199 invoice package installation and retained upgrade', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('invoice_package', 18872, 199, {
      project: `invoice-governance-owned-${randomUUID().replaceAll('-', '')}`,
      port: await freeResourcePort(),
    });
    await installWorkerBindingFixtureStub(stack);
    config = {
      ...stack.apiConnection,
      user: 'agentdb_migrator',
    };
    schemaName = `tenant_t_${stack.ids['tenantA']!.replaceAll('-', '')}`;
    const manifest = parseModuleManifest(
      JSON.parse(await readFile(`${bundlePath}/manifest.json`, 'utf8')),
    );
    digest = manifestDigest(manifest);
    await initializeApplication(config, {
      applicationKey: `test.invoice-${suffix}`,
      mode: 'attach',
      tenantId: stack.ids['tenantA'],
      operatorPrincipalId: stack.ids['a2-mailbox-admin'],
    });
  }, 120000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('creates no invoice domain before explicit installation and installs the exact real bundle', async () => {
    const before = await stack.ownerQuery('SELECT to_regclass($1) AS table', [
      `${schemaName}.invoice_documents`,
    ]);
    expect(before.rows[0]?.['table']).toBeNull();
    const denied = await stack.post(
      '/v1/agent-settings',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        schemaKey: 'invoice.processor.v1',
        expectedVersion: 0,
        values: settingsValues(stack),
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(denied.status).toBe(403);
    expect(denied.body['code']).toBe('capability_not_installed');
    const specialization = await stack.post(
      '/v1/agent-specializations',
      {
        installationId: stack.ids['installationA'],
        specializationKey: 'invoice.before-install',
        moduleKey: 'cogit.invoice.v1',
        expectedVersion: 0,
        extensionFields: [],
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(specialization.status).toBe(403);
    expect(specialization.body['code']).toBe('capability_not_installed');
    expect(
      (
        await stack.ownerQuery('SELECT to_regclass($1) AS table', [
          `${schemaName}.invoice_documents`,
        ])
      ).rows[0]?.['table'],
    ).toBeNull();
    const installed = await applyModule(
      config,
      {
        tenantId: stack.ids['tenantA'],
        installationId: stack.ids['installationA'],
        bundlePath,
        approvedArtifactSha256: digest,
        requirements: [
          { module_key: 'cogit.invoice', version: '1.0.0', artifact_sha256: digest, exports: refs },
        ],
        expectedRevision: 0,
      },
      [{ moduleKey: 'cogit.invoice', artifactSha256: digest }],
    );
    expect(installed.status).toBe('installed');
    expect(installed.ledger).toHaveLength(7);
    expect(installed.artifactSha256).toBe(digest);
  });

  it('seeds a distinct mandatory alias binding at each registered point', async () => {
    const bindings = await stack.ownerQuery(
      `SELECT p.policy_key,v.enforcement_point,b.required,b.active FROM core.policy_bindings b JOIN core.policies p USING(tenant_id,policy_id) JOIN core.policy_versions v USING(tenant_id,policy_version_id) WHERE b.tenant_id=$1 AND b.installation_id=$2 AND v.evaluator_export='policy.legacy' ORDER BY p.policy_key`,
      [stack.ids['tenantA'], stack.ids['installationA']],
    );
    const bindingRows = bindings.rows as Record<string, unknown>[];
    expect(bindingRows).toHaveLength(8);
    expect(new Set(bindingRows.map((row) => row['policy_key'])).size).toBe(8);
    for (const row of bindingRows) expect(row).toMatchObject({ required: true, active: true });
    expect(
      bindingRows.filter((row) => row['enforcement_point'] === 'intake.classify'),
    ).toHaveLength(2);
    expect(bindingRows.filter((row) => row['enforcement_point'] === 'invoice.match')).toHaveLength(
      2,
    );
    expect(
      bindingRows.filter((row) => row['enforcement_point'] === 'financial.prepare'),
    ).toHaveLength(4);
  });

  it('runs the installed settings validator through authenticated HTTP and commits module sources', async () => {
    const result = await stack.post(
      '/v1/agent-settings',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        schemaKey: 'invoice.processor.v1',
        expectedVersion: 0,
        values: settingsValues(stack),
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    const created = await stack.post(
      '/v1/governance/snapshots',
      {
        installationId: stack.ids['installationA'],
        settingsKey: 'invoice.processor',
        expectedSettingsVersion: 1,
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    snapshot = created.body;
    expect(snapshot['moduleSettings']).toMatchObject({
      moduleKey: 'cogit.invoice',
      moduleVersion: '1.0.0',
      artifactSha256: digest,
      legacySettingsRevision: 1,
    });
  });

  it('requires and records actual worker evidence coverage at all three registered points', async () => {
    let specialization!: Awaited<ReturnType<typeof stack.post>>;
    for (let revision = 0; revision < 100; revision++) {
      const body = {
        installationId: stack.ids['installationA'],
        specializationKey: `invoice.fixture-${revision}`,
        moduleKey: 'cogit.invoice.v1',
        expectedVersion: revision,
        extensionFields: [],
      };
      const headers = stack.mailboxAdmin(randomUUID());
      specialization = await stack.post('/v1/agent-specializations', body, headers);
      expect(specialization.status, JSON.stringify(specialization.body)).toBe(201);
      expect(specialization.body['schemaName']).toBe(schemaName);
      if (revision === 0) {
        expect((await stack.post('/v1/agent-specializations', body, headers)).body).toEqual(
          specialization.body,
        );
        expect(
          (await stack.post('/v1/agent-specializations', body, stack.mailboxAdmin(randomUUID())))
            .status,
        ).toBe(409);
      }
    }
    expect(
      (await stack.ownerQuery('SELECT count(*)::int AS n FROM core.agent_specialization_versions'))
        .rows[0]?.['n'],
    ).toBe(100);
    expect(
      (
        await stack.ownerQuery(
          "SELECT count(*)::int AS n FROM pg_namespace WHERE nspname LIKE 'tenant_t_%'",
        )
      ).rows[0]?.['n'],
    ).toBe(1);
    await expect(
      stack.ownerQuery('DELETE FROM core.agent_specialization_versions'),
    ).rejects.toThrow();
    const source = await finalizeArtifactViaApi(stack, 'isolated-package-pdf', randomUUID(), {
      mediaType: 'application/pdf',
    });
    const envelope = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ sourceArtifactId: source.artifactId }),
      randomUUID(),
    );
    const settings = snapshot['settings'] as Record<string, unknown>;
    const admitted = await stack.post(
      '/v1/processing-items/admit',
      {
        namespace: 'invoice:test-account',
        sourceArtifactId: source.artifactId,
        contentSha256: source.sha256,
        configurationSha256: settings['contentSha256'],
        installationId: stack.ids['installationA'],
        governanceSnapshotId: snapshot['snapshotId'],
        inputAttachments: [
          {
            artifactId: source.artifactId,
            sha256: source.sha256,
            byteLength: source.byteLength,
            mediaType: source.mediaType,
          },
        ],
        intake: {
          source: 'test',
          externalEventId: randomUUID(),
          artifactId: envelope.artifactId,
          artifact: {
            sha256: envelope.sha256,
            byteLength: envelope.byteLength,
            mediaType: envelope.mediaType,
            classification: envelope.classification,
          },
          sourceType: 'test.document',
        },
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    const active = (await claimAndParse(stack, String(admitted.body['dispatchId']), randomUUID()))
      .resource;
    const started = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/executions`,
      { generation: active.generation },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const executionId = String(started.body['executionId']);
    const commitment = (item: Record<string, unknown>) => ({
      artifactId: item['artifactId'],
      sha256: item['sha256'],
      byteLength: item['byteLength'],
      mediaType: item['mediaType'],
    });
    const sourceRef = commitment(source);
    async function artifact(content: object): Promise<ReturnType<typeof commitment>> {
      const uploaded = await stack.post(
        `/v1/worker/executions/${executionId}/artifacts`,
        {
          generation: active.generation,
          mediaType: 'application/json',
          content: JSON.stringify(content),
        },
        stack.workerAttempt(active.token, randomUUID()),
      );
      expect(uploaded.status, JSON.stringify(uploaded.body)).toBe(201);
      return commitment(uploaded.body);
    }
    const facts = { ...financialFacts(), operation: 'voucher_assignment' };
    const extraction = await artifact({ schema: 'isolated-package-extraction' });
    const result = await artifact(financialResult(sourceRef, extraction, facts));
    const assignmentManifest = financialManifest(
      stack.ids['tenantA']!,
      sourceRef,
      extraction,
      result,
      facts,
    );
    const assignmentPlan = {
      ...assignmentManifest.plan,
      bank_account_id: facts.bank_account_id,
      assignment_amount: facts.bookkeeping_amount,
      assignment_currency: facts.bookkeeping_currency,
      score: facts.match_score,
      voucher: { voucher_id: 'fixture-voucher' },
      transaction: { transaction_id: 'fixture-transaction', account_id: facts.bank_account_id },
    };
    const committedManifest = {
      ...assignmentManifest,
      plan: assignmentPlan,
      plan_sha256: createHash('sha256').update(rfc8785(assignmentPlan)).digest('hex'),
    };
    const manifest = await artifact(committedManifest);
    const stageFacts = {
      ...facts,
      operation: 'read_only',
      bookkeeping_amount: '0',
      bookkeeping_currency: 'XXX',
    };
    for (const point of ['intake.classify', 'invoice.match', 'financial.prepare']) {
      const input = point === 'financial.prepare' ? manifest : result;
      const before = await stack.post(
        `/v1/worker/executions/${executionId}/governance/coverage`,
        { generation: active.generation, enforcementPoint: point, inputSha256: input['sha256'] },
        stack.workerAttempt(active.token, randomUUID()),
      );
      expect(before.status, JSON.stringify(before.body)).toBe(200);
      expect(before.body['allowed']).toBe(false);
      const evaluated = await stack.post(
        `/v1/worker/executions/${executionId}/governance/evaluations`,
        {
          generation: active.generation,
          enforcementPoint: point,
          inputArtifactId: input['artifactId'],
          inputSha256: input['sha256'],
          evidenceArtifactId: result['artifactId'],
          evidenceSha256: result['sha256'],
          facts: point === 'financial.prepare' ? facts : stageFacts,
        },
        stack.workerAttempt(active.token, randomUUID()),
      );
      if (evaluated.status !== 200) {
        const diagnostic = new pg.Client(config);
        await diagnostic.connect();
        try {
          await diagnostic.query('BEGIN');
          await diagnostic.query('SET ROLE agentdb_owner');
          await diagnostic.query('SELECT core.begin_request($1,NULL,$2,$3,$4,$5)', [
            'worker',
            stack.ids['worker1'],
            randomUUID(),
            randomUUID(),
            active.attemptId,
          ]);
          await diagnostic.query('SELECT core.bind_module_attempt_token($1,$2)', [
            active.attemptId,
            active.token,
          ]);
          const resultJson = financialResult(sourceRef, extraction, facts);
          const manifestJson = point === 'financial.prepare' ? committedManifest : resultJson;
          await diagnostic.query(
            'SELECT core.assert_governance_material($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
            [
              executionId,
              active.generation,
              point,
              input['artifactId'],
              input['sha256'],
              result['artifactId'],
              result['sha256'],
              point === 'financial.prepare' ? facts : stageFacts,
              JSON.stringify(manifestJson),
              JSON.stringify(resultJson),
            ],
          );
          await diagnostic.query(
            'SELECT core.evaluate_execution_policies($1,$2,$3,$4,$5,$6,$7,$8)',
            [
              executionId,
              active.generation,
              point,
              input['artifactId'],
              input['sha256'],
              result['artifactId'],
              result['sha256'],
              point === 'financial.prepare' ? facts : stageFacts,
            ],
          );
        } catch (error) {
          const failure = error as { message?: string; detail?: string; where?: string };
          throw new Error(`${point}: ${failure.message}; ${failure.detail}; ${failure.where}`);
        } finally {
          await diagnostic.query('ROLLBACK');
          await diagnostic.end();
        }
      }
      expect(evaluated.status, point + ': ' + JSON.stringify(evaluated.body)).toBe(200);
      const entries = evaluated.body['evaluations'] as Record<string, unknown>[];
      expect(entries).toHaveLength(point === 'financial.prepare' ? 4 : 2);
      expect(entries.every((entry) => entry['outcome'] === 'allowed')).toBe(true);
      const after = await stack.post(
        `/v1/worker/executions/${executionId}/governance/coverage`,
        { generation: active.generation, enforcementPoint: point, inputSha256: input['sha256'] },
        stack.workerAttempt(active.token, randomUUID()),
      );
      expect(after.status, JSON.stringify(after.body)).toBe(200);
      expect(after.body).toMatchObject({ allowed: true, complete: true });
    }
    const observedInput = {
      processingId: admitted.body['processingId'],
      specializationVersionId: specialization.body['specializationVersionId'],
      expectedVersion: 0,
      resultArtifactId: result['artifactId'],
      resultSha256: result['sha256'],
      invoice: {
        supplier: 'Fixture Supplier',
        invoiceNumber: 'FIX-01',
        invoiceDate: '2026-10-01',
        grossAmount: facts['source_amount'],
        currency: facts['source_currency'],
      },
      status: 'matched',
      extensions: '{}',
    };
    const observedEnvelope = {
      generation: active.generation,
      executionId,
      moduleVersion: '1.0.0',
      artifactSha256: digest,
      exportVersion: '1.0.0',
      contractId: 'invoice.documents.observe.v1',
      workerRequestId: randomUUID(),
      input: observedInput,
    };
    const observationPath = `/v1/worker/attempts/${active.attemptId}/modules/cogit.invoice/commands/documents.observe`;
    const observed = await stack.post(
      observationPath,
      observedEnvelope,
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(observed.status, JSON.stringify(observed.body)).toBe(200);
    expect(observed.body).toMatchObject({ status: 'matched', version: 1 });
    expect(observed.body['provenance']).toEqual([
      expect.objectContaining({
        installationId: stack.ids['installationA'],
        processingId: admitted.body['processingId'],
        attemptId: active.attemptId,
        resultArtifactId: result['artifactId'],
      }),
    ]);
    const tamperedObservation = await stack.post(
      observationPath,
      {
        ...observedEnvelope,
        workerRequestId: randomUUID(),
        input: {
          ...observedInput,
          expectedVersion: 1,
          invoice: { ...observedInput.invoice, supplier: 'Forged supplier' },
        },
      },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(tamperedObservation.status).toBe(403);
    for (const patch of [
      { extensions: '{"unknown":1}' },
      { resultArtifactId: randomUUID() },
      { invoice: { ...observedInput.invoice, grossAmount: '-1' } },
      { invoice: { ...observedInput.invoice, currency: 'eur' } },
    ]) {
      const invalid = await stack.post(
        observationPath,
        {
          ...observedEnvelope,
          workerRequestId: randomUUID(),
          input: { ...observedInput, expectedVersion: 1, ...patch },
        },
        stack.workerAttempt(active.token, randomUUID()),
      );
      expect([400, 403, 404]).toContain(invalid.status);
    }
    const concurrent = await Promise.all(
      [1, 2].map(() =>
        stack.post(
          observationPath,
          {
            ...observedEnvelope,
            workerRequestId: randomUUID(),
            input: { ...observedInput, expectedVersion: 1 },
          },
          stack.workerAttempt(active.token, randomUUID()),
        ),
      ),
    );
    expect(concurrent.map((response) => response.status).sort()).toEqual([200, 409]);
    for (let revision = 3; revision <= 104; revision++) {
      const updated = await stack.post(
        observationPath,
        {
          ...observedEnvelope,
          workerRequestId: randomUUID(),
          input: { ...observedInput, expectedVersion: revision - 1 },
        },
        stack.workerAttempt(active.token, randomUUID()),
      );
      expect(updated.status, JSON.stringify(updated.body)).toBe(200);
      expect(updated.body['version']).toBe(revision);
    }
    const historyPath = `/v1/tenants/${stack.ids['tenantA']}/modules/cogit.invoice/queries/documents.history`;
    const history = (input: object, headers = stack.mailboxAdmin(randomUUID())) =>
      stack.post(
        historyPath,
        {
          input: { objectId: observed.body['invoiceId'], ...input },
          contractId: 'invoice.documents.history.v1',
        },
        headers,
      );
    const firstPage = await history({});
    expect(firstPage.status, JSON.stringify(firstPage.body)).toBe(200);
    expect(firstPage.body['observations']).toHaveLength(100);
    expect(firstPage.body).toMatchObject({ hasMore: true, nextAfterRevision: 100 });
    const secondPage = await history({ afterRevision: 100, limit: 3 });
    expect(
      (secondPage.body['observations'] as { revision: number }[]).map((item) => item.revision),
    ).toEqual([101, 102, 103]);
    expect(secondPage.body).toMatchObject({ hasMore: true, nextAfterRevision: 103 });
    const lastPage = await history({ afterRevision: 103 });
    expect(
      (lastPage.body['observations'] as { revision: number }[]).map((item) => item.revision),
    ).toEqual([104]);
    expect(lastPage.body).toMatchObject({ hasMore: false, nextAfterRevision: null });
    expect((await history({ afterRevision: 104 })).body).toMatchObject({
      observations: [],
      hasMore: false,
      nextAfterRevision: null,
    });
    expect((await history({}, stack.bev(randomUUID()))).status).toBe(404);
    for (const input of [{ limit: 101 }, { afterRevision: -1 }, { tenantId: stack.ids['tenantA'] }])
      expect((await history(input)).status).toBe(400);
    await expect(
      stack.ownerQuery(`DELETE FROM ${schemaName}.invoice_observations`),
    ).rejects.toThrow();
    for (const sql of [
      `SELECT * FROM ${schemaName}.invoice_documents`,
      `UPDATE ${schemaName}.invoice_documents SET status='booked'`,
      `CREATE TABLE ${schemaName}.unauthorized(id integer)`,
      `SELECT ${schemaName}.invoice_observe('{}'::jsonb,'{}'::jsonb)`,
    ])
      await expect(stack.ownerQuery(`SET ROLE agentdb_api; ${sql}`)).rejects.toThrow();
    // Simulate a canonical provider response after an actual protected preparation;
    // no provider network call is made by this fixture.
    await stack.ownerQuery(
      "INSERT INTO core.provider_operations(provider,operation,idempotent,has_status_lookup) VALUES('lexware','voucher_assignment',false,true) ON CONFLICT DO NOTHING",
    );
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) SELECT tenant_id,gen_random_uuid(),worker_principal_id,'action.execute','{}'::jsonb FROM core.work_attempts WHERE attempt_id=$1",
      [active.attemptId],
    );
    const prepared = await stack.post(
      `/v1/worker/executions/${executionId}/actions`,
      {
        generation: active.generation,
        provider: 'lexware',
        credentialAccount: facts.credential_account,
        operation: facts.operation,
        idempotencyKey: randomUUID(),
        inputArtifactId: manifest['artifactId'],
        inputSha256: manifest['sha256'],
        inputAttachments: [sourceRef, extraction, result].sort((a, b) =>
          String(a.artifactId).localeCompare(String(b.artifactId)),
        ),
        governanceSnapshotId: snapshot['snapshotId'],
        governanceFacts: facts,
        evidenceArtifactId: result['artifactId'],
        evidenceSha256: result['sha256'],
      },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
    const actionId = String(prepared.body['actionId']);
    await stack.ownerQuery(
      "UPDATE core.actions SET lifecycle='succeeded' WHERE tenant_id=$1 AND action_id=$2",
      [stack.ids['tenantA'], actionId],
    );
    const providerAttemptId = randomUUID();
    const receipt = await artifact({
      schema: 'invoice.provider-result.v1',
      action_id: actionId,
      operation: 'voucher_assignment',
      input_sha256: manifest['sha256'],
      result: {
        action_state: 'succeeded',
        dry_run: false,
        read_back: {
          voucher_id: 'fixture-voucher',
          transaction_id: 'fixture-transaction',
          assigned_amount: facts.bookkeeping_amount,
          assigned_currency: facts.bookkeeping_currency,
          source: 'isolated-canonical-provider',
        },
      },
    });
    await stack.ownerQuery(
      "INSERT INTO core.action_attempts(tenant_id,attempt_id,action_id,generation,kind,lifecycle,outcome) VALUES($1,$2,$3,1,'dispatch','succeeded','applied')",
      [stack.ids['tenantA'], providerAttemptId, actionId],
    );
    await stack.ownerQuery('INSERT INTO core.action_evidence_artifacts VALUES($1,$2,$3,$4)', [
      stack.ids['tenantA'],
      actionId,
      providerAttemptId,
      receipt.artifactId,
    ]);
    const bookingInput = {
      invoiceId: observed.body['invoiceId'],
      expectedVersion: 104,
      actionId,
      evidenceArtifactId: receipt.artifactId,
      provider: 'lexware',
      organizationId: facts.organization_id,
      accountId: facts.bank_account_id,
      transactionId: 'fixture-transaction',
      voucherId: 'fixture-voucher',
      amount: facts.bookkeeping_amount,
      currency: facts.bookkeeping_currency,
    };
    const bookingEnvelope = {
      ...observedEnvelope,
      contractId: 'invoice.booking.verify.v1',
      workerRequestId: randomUUID(),
      input: bookingInput,
    };
    const bookingPath = `/v1/worker/attempts/${active.attemptId}/modules/cogit.invoice/commands/booking.verify`;
    for (const patch of [
      { transactionId: 'forged' },
      { amount: '1.00' },
      { organizationId: randomUUID() },
      { currency: 'USD' },
    ]) {
      const deniedBooking = await stack.post(
        bookingPath,
        { ...bookingEnvelope, workerRequestId: randomUUID(), input: { ...bookingInput, ...patch } },
        stack.workerAttempt(active.token, randomUUID()),
      );
      expect(deniedBooking.status, JSON.stringify(deniedBooking.body)).toBe(403);
    }
    expect(
      (await stack.ownerQuery(`SELECT count(*)::int AS n FROM ${schemaName}.invoice_matches`))
        .rows[0]?.['n'],
    ).toBe(0);
    const bookingKey = randomUUID();
    const booked = await stack.post(
      bookingPath,
      bookingEnvelope,
      stack.workerAttempt(active.token, bookingKey),
    );
    expect(booked.status, JSON.stringify(booked.body)).toBe(200);
    expect(booked.body).toMatchObject({
      status: 'booked',
      version: 105,
      booking: {
        actionId,
        transactionId: 'fixture-transaction',
        voucherId: 'fixture-voucher',
        amount: '142.6800',
      },
    });
    const bookingReplay = await stack.post(
      bookingPath,
      bookingEnvelope,
      stack.workerAttempt(active.token, bookingKey),
    );
    expect(bookingReplay.body).toEqual(booked.body);
    expect(
      (
        await stack.ownerQuery(
          "SELECT count(*)::int AS n FROM core.events WHERE type_key='invoice.booking_verified'",
        )
      ).rows[0]?.['n'],
    ).toBe(1);
    expect(
      (await stack.ownerQuery(`SELECT count(*)::int AS n FROM ${schemaName}.invoice_matches`))
        .rows[0]?.['n'],
    ).toBe(1);
    await expect(stack.ownerQuery(`DELETE FROM ${schemaName}.invoice_matches`)).rejects.toThrow();
    expect(
      (
        await stack.get(
          `/v1/invoice-documents/${String(observed.body['invoiceId'])}`,
          stack.ada(randomUUID()),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await stack.post(
          `/v1/worker/attempts/${active.attemptId}/invoice-documents`,
          observedInput,
          stack.workerAttempt(active.token, randomUUID()),
        )
      ).status,
    ).toBe(404);
    const forged = await stack.post(
      `/v1/worker/executions/${executionId}/governance/evaluations`,
      {
        generation: active.generation,
        enforcementPoint: 'financial.prepare',
        inputArtifactId: manifest['artifactId'],
        inputSha256: manifest['sha256'],
        evidenceArtifactId: result['artifactId'],
        evidenceSha256: result['sha256'],
        facts: { ...facts, bookkeeping_amount: '1.00' },
      },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect(forged.status).toBe(400);
    const crossTenant = await stack.get(
      `/v1/governance/snapshots/${String(snapshot['snapshotId'])}`,
      stack.bev(randomUUID()),
    );
    expect(crossTenant.status).toBe(404);
    await proveSharedInvoiceIdentity({
      stack,
      config,
      bundlePath,
      digest,
      schemaName,
      source,
      invoiceId: String(observed.body['invoiceId']),
      originalAttempt: active,
      originalLookup: {
        ...observedEnvelope,
        contractId: 'invoice.documents.lookup.v1',
        input: { processingId: admitted.body['processingId'] },
      },
    });
    await stack.expireFixtureAttempt(active.attemptId);
    const stale = await stack.post(
      `/v1/worker/attempts/${active.attemptId}/modules/cogit.invoice/queries/documents.lookup`,
      {
        ...observedEnvelope,
        contractId: 'invoice.documents.lookup.v1',
        input: { processingId: admitted.body['processingId'] },
      },
      stack.workerAttempt(active.token, randomUUID()),
    );
    expect([401, 409]).toContain(stale.status);
  }, 120000);

  it('keeps two explicitly installed tenant domains and generic resource reads isolated', async () => {
    const tenantB = stack.ids['tenantB']!;
    const schemaB = `tenant_t_${tenantB.replaceAll('-', '')}`;
    expect(
      (await stack.ownerQuery('SELECT to_regclass($1) AS table', [`${schemaB}.invoice_documents`]))
        .rows[0]?.['table'],
    ).toBeNull();
    await stack.ownerQuery(
      "UPDATE core.memberships SET role_name='tenant_admin' WHERE tenant_id=$1 AND principal_id=$2",
      [tenantB, stack.ids['bev']],
    );
    await initializeApplication(config, {
      applicationKey: `test.invoice-b-${suffix}`,
      mode: 'attach',
      tenantId: tenantB,
      operatorPrincipalId: stack.ids['bev'],
    });
    const installed = await applyModule(
      config,
      { tenantId: tenantB, bundlePath, approvedArtifactSha256: digest, expectedRevision: 0 },
      [{ moduleKey: 'cogit.invoice', artifactSha256: digest }],
    );
    expect(installed.status).toBe('installed');
    expect(
      (
        await stack.ownerQuery(
          'SELECT module_key FROM core.agent_installation_modules WHERE tenant_id=$1',
          [tenantB],
        )
      ).rows,
    ).toEqual([]);
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'action.execute','{}')",
      [tenantB, stack.ids['bev']],
    );
    async function unboundAction(operation = 'voucher_assignment', provider = 'lexware') {
      return stack.post(
        '/v1/actions',
        {
          provider,
          operation,
          credentialAccount: 'unbound-guard-probe',
          idempotencyKey: randomUUID(),
          inputSha256: 'a'.repeat(64),
        },
        stack.bev(randomUUID()),
      );
    }
    const unbound = await unboundAction();
    expect(unbound.status, JSON.stringify(unbound.body)).toBe(403);
    expect(unbound.body['code']).toBe('permission_denied');
    const hold = randomUUID();
    await stack.ownerQuery(
      "INSERT INTO core.module_installation_runs(tenant_id,attempt_id,module_key,target_version,artifact_sha256,base_version,base_revision,status) VALUES($1,$2,'cogit.invoice','2.0.0',$3,'1.0.0',1,'applying')",
      [tenantB, hold, digest],
    );
    await stack.ownerQuery(
      "UPDATE core.tenant_modules SET admission_hold=$2 WHERE tenant_id=$1 AND module_key='cogit.invoice'",
      [tenantB, hold],
    );
    try {
      const held = await unboundAction();
      expect(held.status, JSON.stringify(held.body)).toBe(403);
      expect(held.body['code']).toBe('permission_denied');
      const ordinary = await unboundAction('succeed', 'test');
      expect(ordinary.status, JSON.stringify(ordinary.body)).toBe(201);
    } finally {
      await stack.ownerQuery(
        "UPDATE core.tenant_modules SET admission_hold=NULL WHERE tenant_id=$1 AND module_key='cogit.invoice'",
        [tenantB],
      );
      await stack.ownerQuery(
        "UPDATE core.module_installation_runs SET status='failed',finished_at=clock_timestamp() WHERE tenant_id=$1 AND attempt_id=$2",
        [tenantB, hold],
      );
    }
    const modern = JSON.parse(await readFile(`${bundlePath}/manifest.json`, 'utf8'));
    modern.version = '2.0.0';
    modern.upgradeFrom = ['0.0.0', '1.0.0'];
    delete modern.hooks.governance.action;
    const modernDigest = manifestDigest(parseModuleManifest(modern));
    const upgradeDirectory = await mkdtemp(join(tmpdir(), 'agentdb-unbound-upgrade-'));
    try {
      await cp(bundlePath, upgradeDirectory, { recursive: true });
      await writeFile(join(upgradeDirectory, 'manifest.json'), JSON.stringify(modern), 'utf8');
      const upgraded = await applyModule(
        config,
        {
          tenantId: tenantB,
          bundlePath: upgradeDirectory,
          approvedArtifactSha256: modernDigest,
          expectedRevision: 1,
        },
        [{ moduleKey: 'cogit.invoice', artifactSha256: modernDigest }],
      );
      expect(upgraded.status).toBe('installed');
      expect(upgraded.moduleVersion).toBe('2.0.0');
      expect(
        (
          await stack.ownerQuery(
            'SELECT module_key FROM core.agent_installation_modules WHERE tenant_id=$1',
            [tenantB],
          )
        ).rows,
      ).toEqual([]);
      const protectedAfterUpgrade = await unboundAction();
      expect(protectedAfterUpgrade.status, JSON.stringify(protectedAfterUpgrade.body)).toBe(403);
      expect(protectedAfterUpgrade.body['code']).toBe('permission_denied');
    } finally {
      await rm(upgradeDirectory, { recursive: true, force: true });
    }
    const uninstalled = structuredClone(modern);
    uninstalled.version = '3.0.0';
    uninstalled.hooks.governance.action = {
      provider: 'test',
      operations: ['succeed'],
      enforcementPoint: 'financial.prepare',
      prerequisitePoints: ['intake.classify', 'invoice.match'],
    };
    const uninstalledDigest = manifestDigest(parseModuleManifest(uninstalled));
    await stack.ownerQuery(
      "INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,approved_by) VALUES('cogit.invoice','3.0.0',$1,$2,$3)",
      [uninstalledDigest, uninstalled, stack.ids['a2-mailbox-admin']],
    );
    for (const status of ['pending', 'failed']) {
      await stack.ownerQuery(
        "INSERT INTO core.module_installation_runs(tenant_id,attempt_id,module_key,target_version,artifact_sha256,base_version,base_revision,status) VALUES($1,gen_random_uuid(),'cogit.invoice','3.0.0',$2,'2.0.0',2,$3)",
        [tenantB, uninstalledDigest, status],
      );
    }
    const neverInstalled = await unboundAction('succeed', 'test');
    expect(neverInstalled.status, JSON.stringify(neverInstalled.body)).toBe(201);
    // Exercise the real trigger with a retained version after active metadata changes.
    // All fixture metadata and the probe table disappear on rollback.
    const retainedActionProbe = `"${schemaB}".retained_action_probe`;
    const retained = new pg.Client(config);
    await retained.connect();
    try {
      await retained.query('BEGIN');
      await retained.query('SET LOCAL ROLE agentdb_owner');
      const retainedInstallationId = randomUUID();
      const retainedInstallation = await retained.query(
        'INSERT INTO core.agent_installations(tenant_id,installation_id,definition_id,version_id,agent_principal_id,status,executable_sha256,manifest_sha256) SELECT $1,$2,definition_id,version_id,$3,status,executable_sha256,manifest_sha256 FROM core.agent_installations WHERE tenant_id=$4 AND installation_id=$5',
        [
          tenantB,
          retainedInstallationId,
          stack.ids['bev'],
          stack.ids['tenantA'],
          stack.ids['installationA'],
        ],
      );
      expect(retainedInstallation.rowCount).toBe(1);
      await retained.query(
        "INSERT INTO core.agent_installation_modules(tenant_id,installation_id,module_key,version,artifact_sha256,exports) VALUES($1,$2,'cogit.invoice','1.0.0',$3,'[]')",
        [tenantB, retainedInstallationId, digest],
      );
      await retained.query(
        "UPDATE core.tenant_modules SET version='2.0.0',artifact_sha256=$2,revision=2 WHERE tenant_id=$1 AND module_key='cogit.invoice'",
        [tenantB, modernDigest],
      );
      await retained.query(
        "UPDATE core.module_installation_runs SET status='failed' WHERE tenant_id=$1 AND module_key='cogit.invoice' AND status='installed'",
        [tenantB],
      );
      await retained.query(
        `CREATE TABLE ${retainedActionProbe}(LIKE core.actions INCLUDING DEFAULTS)`,
      );
      await retained.query(
        `CREATE TRIGGER retained_action_probe BEFORE INSERT ON ${retainedActionProbe} FOR EACH ROW EXECUTE FUNCTION core.guard_governed_action()`,
      );
      await retained.query('SAVEPOINT denied_probe');
      await expect(
        retained.query(
          `INSERT INTO ${retainedActionProbe}(tenant_id,action_id,lifecycle,provider,credential_account,operation,idempotency_key,principal_id,input_sha256) VALUES($1,gen_random_uuid(),'prepared','lexware','probe','voucher_assignment','probe',$2,decode(repeat('a',64),'hex'))`,
          [tenantB, stack.ids['bev']],
        ),
      ).rejects.toMatchObject({ message: 'permission_denied' });
      await retained.query('ROLLBACK TO SAVEPOINT denied_probe');
      expect((await retained.query(`SELECT * FROM ${retainedActionProbe}`)).rows).toEqual([]);
      await retained.query(
        "DELETE FROM core.agent_installation_modules WHERE tenant_id=$1 AND module_key='cogit.invoice'",
        [stack.ids['tenantA']],
      );
      await retained.query(
        "UPDATE core.tenant_modules SET version='2.0.0',artifact_sha256=$2,revision=2 WHERE tenant_id=$1 AND module_key='cogit.invoice'",
        [stack.ids['tenantA'], modernDigest],
      );
      await retained.query(
        "UPDATE core.module_installation_runs SET status='failed' WHERE tenant_id=$1 AND module_key='cogit.invoice' AND status='installed'",
        [stack.ids['tenantA']],
      );
      expect(
        (
          await retained.query(
            "SELECT run_id FROM core.run_module_dependencies WHERE tenant_id=$1 AND module_key='cogit.invoice' AND version='1.0.0'",
            [stack.ids['tenantA']],
          )
        ).rows.length,
      ).toBeGreaterThan(0);
      await retained.query('SAVEPOINT denied_run_pin_probe');
      await expect(
        retained.query(
          `INSERT INTO ${retainedActionProbe}(tenant_id,action_id,lifecycle,provider,credential_account,operation,idempotency_key,principal_id,input_sha256) VALUES($1,gen_random_uuid(),'prepared','lexware','probe','voucher_assignment','run-pin-probe',$2,decode(repeat('a',64),'hex'))`,
          [stack.ids['tenantA'], stack.ids['cam']],
        ),
      ).rejects.toMatchObject({ message: 'permission_denied' });
      await retained.query('ROLLBACK TO SAVEPOINT denied_run_pin_probe');
      expect((await retained.query(`SELECT * FROM ${retainedActionProbe}`)).rows).toEqual([]);
    } finally {
      await retained.query('ROLLBACK');
      await retained.end();
    }
    const list = await stack.get('/v1/data/invoice-documents', stack.bev(randomUUID()));
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    expect(list.body['items']).toEqual([]);
    const tenantA = await stack.ownerQuery(
      `SELECT invoice_id FROM ${schemaName}.invoice_documents`,
    );
    expect(tenantA.rows).toHaveLength(1);
    const crossTenant = await stack.get(
      `/v1/data/invoice-documents/${String(tenantA.rows[0]?.['invoice_id'])}`,
      stack.bev(randomUUID()),
    );
    expect(crossTenant.status).toBe(404);
    expect(
      (await stack.ownerQuery(`SELECT invoice_id FROM ${schemaB}.invoice_documents`)).rows,
    ).toEqual([]);
    const crossTenantBundle = await mkdtemp(join(tmpdir(), 'agentdb-invoice-tenant-b-fence-'));
    try {
      await cp(bundlePath, crossTenantBundle, { recursive: true });
      await writeFile(join(crossTenantBundle, 'manifest.json'), JSON.stringify(modern), 'utf8');
      await proveCrossTenantInvoiceFence({
        stack,
        config,
        bundlePath: crossTenantBundle,
        digest: modernDigest,
        schemaName,
      });
    } finally {
      await rm(crossTenantBundle, { recursive: true, force: true });
    }
  });
  it('retains installed invoice data after physical schema228 and rejects a fresh incompatible historical install', async () => {
    const before = await stack.get('/v1/data/invoice-documents', stack.mailboxAdmin(randomUUID()));
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    const pins = await stack.ownerQuery(
      'SELECT tenant_id,installation_id,module_key,version,artifact_sha256 FROM core.agent_installation_modules ORDER BY tenant_id,installation_id,module_key',
    );
    await dropWorkerBindingFixtureStub(stack);
    await migrateGovernanceFixture(stack);
    expect(
      Number(
        (await stack.ownerQuery('SELECT max(sequence) AS head FROM core.schema_migrations'))
          .rows[0]?.['head'],
      ),
    ).toBe(341);
    const after = await stack.get('/v1/data/invoice-documents', stack.mailboxAdmin(randomUUID()));
    expect(after).toEqual(before);
    expect(
      (
        await stack.ownerQuery(
          'SELECT tenant_id,installation_id,module_key,version,artifact_sha256 FROM core.agent_installation_modules ORDER BY tenant_id,installation_id,module_key',
        )
      ).rows,
    ).toEqual(pins.rows);
    const operator = await stack.post(
      '/v1/admin/principals/resolve',
      {
        issuer: 'https://idp.example',
        subject: `fresh-historical-${suffix}`,
        kind: 'user',
        displayName: 'Fresh historical compatibility probe',
      },
      platformHeaders(randomUUID()),
    );
    expect(operator.status, JSON.stringify(operator.body)).toBe(200);
    const createdTenant = await stack.post(
      '/v1/admin/tenants',
      {
        slug: `fresh-historical-${suffix}`,
        displayName: 'Fresh historical compatibility probe',
      },
      platformHeaders(randomUUID()),
    );
    expect(createdTenant.status, JSON.stringify(createdTenant.body)).toBe(201);
    const activatedTenant = await stack.post(
      `/v1/admin/tenants/${String(createdTenant.body['tenantId'])}/activate`,
      {
        expectedVersion: createdTenant.body['version'],
      },
      platformHeaders(randomUUID()),
    );
    expect(activatedTenant.status, JSON.stringify(activatedTenant.body)).toBe(200);
    const fresh = await initializeApplication(config, {
      applicationKey: `test.incompatible-historical-${suffix}`,
      mode: 'attach',
      tenantId: String(createdTenant.body['tenantId']),
      operatorPrincipalId: String(operator.body['principalId']),
    });
    // The negative check always targets the immutable historical artifact,
    // even when an external compatible bundle is supplied for the positive proof.
    const historicalDigest = manifestDigest(
      parseModuleManifest(
        JSON.parse(await readFile(`${historicalBundlePath}/manifest.json`, 'utf8')),
      ),
    );
    await expect(
      applyModule(
        config,
        {
          tenantId: fresh.tenantId,
          bundlePath: historicalBundlePath,
          approvedArtifactSha256: historicalDigest,
        },
        [{ moduleKey: 'cogit.invoice', artifactSha256: historicalDigest }],
      ),
    ).rejects.toMatchObject({
      code: 'validation_failed',
      detail: 'platform compatibility',
    });
    expect(
      (
        await stack.ownerQuery('SELECT module_key FROM core.tenant_modules WHERE tenant_id=$1', [
          fresh.tenantId,
        ])
      ).rows,
    ).toEqual([]);
  });
});

describe('historical invoice package adoption', () => {
  let historical: GovernanceStack;
  afterAll(async () => {
    await historical?.stop();
  }, 120000);

  it('adopts real schema167 booked history without changing documents, proof, settings revisions or events', async () => {
    historical = await startGovernanceStack('invoice_adoption', 18874, 167, {
      project: `invoice-governance-owned-${randomUUID().replaceAll('-', '')}`,
      port: await freeResourcePort(),
    });
    const historicalConfig: pg.ClientConfig = {
      ...historical.apiConnection,
      user: 'agentdb_migrator',
    };
    const tenant = historical.ids['tenantA']!;
    const historicalSchema = `tenant_t_${tenant.replaceAll('-', '')}`;
    const specialization = (await historical.tenantCommand(
      historical.ids['a2-mailbox-admin']!,
      tenant,
      'specializations.put',
      {
        installationId: historical.ids['installationA'],
        specializationKey: 'invoice.historical',
        moduleKey: 'cogit.invoice.v1',
        expectedVersion: 0,
        extensionFields: [],
      },
    )) as Record<string, unknown>;
    const source = await finalizeArtifactViaApi(historical, 'historical-pdf-bytes', randomUUID(), {
      mediaType: 'application/pdf',
    });
    const input = await finalizeArtifactViaApi(
      historical,
      JSON.stringify({ sourceArtifactId: source.artifactId }),
      randomUUID(),
    );
    const admitted = await historical.post(
      '/v1/processing-items/admit',
      {
        namespace: 'historical-invoice',
        installationId: historical.ids['installationA'],
        sourceArtifactId: source.artifactId,
        contentSha256: source.sha256,
        configurationSha256: 'a'.repeat(64),
        inputAttachments: [
          {
            artifactId: source.artifactId,
            sha256: source.sha256,
            byteLength: source.byteLength,
            mediaType: source.mediaType,
          },
        ],
        intake: {
          source: 'test',
          externalEventId: randomUUID(),
          artifactId: input.artifactId,
          artifact: {
            sha256: input.sha256,
            byteLength: input.byteLength,
            mediaType: input.mediaType,
            classification: input.classification,
          },
          sourceType: 'test.document',
        },
      },
      historical.mailboxAdmin(randomUUID()),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    // Claim through the schema167 command that produced historical attempts.
    // The current queue API requires a pool argument and worker_queue_names(uuid),
    // neither of which exists in this deliberately unmigrated database.
    const claimant = new pg.Client(historicalConfig);
    await claimant.connect();
    let historicalClaim: Record<string, unknown>;
    try {
      await claimant.query('BEGIN');
      await claimant.query('SET ROLE agentdb_owner');
      await claimant.query('SELECT core.begin_request($1,NULL,$2,$3,$4,NULL)', [
        'worker',
        historical.ids['worker1'],
        randomUUID(),
        randomUUID(),
      ]);
      const claim = await claimant.query<{ claim: Record<string, unknown> }>(
        'SELECT core.cmd_claim_work($1::uuid,$2::uuid,$3,$4) AS claim',
        [
          randomUUID(),
          String(admitted.body['dispatchId']),
          randomUUID(),
          createHash('sha256').update('historical-invoice-claim').digest(),
        ],
      );
      if (!claim.rows[0]?.claim) throw new Error('Historical claim did not create an attempt');
      historicalClaim = claim.rows[0].claim;
      await claimant.query('COMMIT');
    } catch (error) {
      await claimant.query('ROLLBACK');
      throw error;
    } finally {
      await claimant.end();
    }
    const active = {
      attemptId: String(historicalClaim['attemptId']),
      generation: Number(historicalClaim['generation']),
      runId: String(historicalClaim['runId']),
      token: String(historicalClaim['token']),
    };
    const evidence = await finalizeArtifactViaApi(
      historical,
      JSON.stringify({ historical: 'committed-result' }),
      randomUUID(),
      { mediaType: 'application/json' },
    );
    await historical.ownerQuery(
      "INSERT INTO core.artifact_links(tenant_id,link_id,artifact_id,object_id,rel) VALUES($1,$2,$3,$4,'evidence')",
      [tenant, randomUUID(), evidence.artifactId, active.runId],
    );
    const projection = {
      attemptId: active.attemptId,
      generation: active.generation,
      processingId: admitted.body['processingId'],
      specializationVersionId: specialization['specializationVersionId'],
      expectedVersion: 0,
      resultArtifactId: evidence.artifactId,
      resultSha256: evidence.sha256,
      invoice: {
        supplier: 'Historical Supplier',
        invoiceNumber: 'OLD-001',
        invoiceDate: '2026-09-01',
        grossAmount: '125.00',
        currency: 'EUR',
      },
      status: 'matched',
      extensions: {},
    };
    const writer = new pg.Client(historicalConfig);
    await writer.connect();
    try {
      await writer.query('BEGIN');
      await writer.query('SET ROLE agentdb_owner');
      await writer.query('SELECT core.begin_request($1,NULL,$2,$3,$4,$5)', [
        'worker',
        historical.ids['worker1'],
        randomUUID(),
        randomUUID(),
        active.attemptId,
      ]);
      await writer.query('SELECT core.cmd_put_invoice_document($1,$2,$3)', [
        projection,
        randomUUID(),
        createHash('sha256').update(JSON.stringify(projection)).digest(),
      ]);
      await writer.query('COMMIT');
    } catch (error) {
      await writer.query('ROLLBACK');
      const failure = error as { message?: string; detail?: string; where?: string };
      throw new Error(`${failure.message}; ${failure.detail}; ${failure.where}`);
    } finally {
      await writer.end();
    }
    const legacy = await populateHistoricalInvoiceHistory({
      stack: historical,
      config: historicalConfig,
      source,
      active,
      processingId: admitted.body['processingId'],
      schemaName: historicalSchema,
    });
    const financialBefore = await historicalFinancialSnapshot(historical, historicalSchema);
    const retainedRevisions = financialBefore.financial[0]?.['revisions'] as unknown[];
    expect(retainedRevisions).toHaveLength(2);
    expect(
      financialBefore.events.map((event) => (event['row'] as Record<string, unknown>)['type_key']),
    ).toEqual(
      expect.arrayContaining([
        'invoice.document_observed',
        'invoice.booking_verified',
        'agent.settings.changed',
      ]),
    );
    const before = await historical.ownerQuery(
      `SELECT to_jsonb(d) AS document,(SELECT jsonb_agg(to_jsonb(o) ORDER BY revision) FROM ${historicalSchema}.invoice_observations o WHERE o.invoice_id=d.invoice_id) AS observations FROM ${historicalSchema}.invoice_documents d`,
    );
    expect(before.rows).toHaveLength(1);
    // Adopt the exact historical artifact within its immutable declared range.
    await migrateGovernanceFixture(historical, 199);
    const adopted = await historical.ownerQuery(
      "SELECT version,revision,status FROM core.tenant_modules WHERE tenant_id=$1 AND module_key='cogit.invoice'",
      [tenant],
    );
    expect(adopted.rows).toEqual([{ version: '0.0.0', revision: '1', status: 'installed' }]);
    await historical.ownerQuery(
      "INSERT INTO core.provider_operations(provider,operation,idempotent,has_status_lookup) VALUES('lexware','voucher_assignment',false,true) ON CONFLICT DO NOTHING",
    );
    const adoptionAction = await historical.post(
      '/v1/actions',
      {
        provider: 'lexware',
        operation: 'voucher_assignment',
        credentialAccount: 'adoption-guard-probe',
        idempotencyKey: randomUUID(),
        inputSha256: 'a'.repeat(64),
      },
      historical.ada(randomUUID()),
    );
    expect(adoptionAction.status, JSON.stringify(adoptionAction.body)).toBe(403);
    expect(adoptionAction.body['code']).toBe('permission_denied');
    await initializeApplication(historicalConfig, {
      applicationKey: `test.adoption-${suffix}`,
      mode: 'attach',
      tenantId: tenant,
      operatorPrincipalId: historical.ids['a2-mailbox-admin'],
    });
    const manifest = parseModuleManifest(
      JSON.parse(await readFile(`${bundlePath}/manifest.json`, 'utf8')),
    );
    const artifactSha = manifestDigest(manifest);
    const installed = await applyModule(
      historicalConfig,
      {
        tenantId: tenant,
        installationId: historical.ids['installationA'],
        bundlePath,
        approvedArtifactSha256: artifactSha,
        expectedRevision: 1,
        requirements: [
          {
            module_key: 'cogit.invoice',
            version: '1.0.0',
            artifact_sha256: artifactSha,
            exports: refs,
          },
        ],
      },
      [{ moduleKey: 'cogit.invoice', artifactSha256: artifactSha }],
    );
    expect(installed.status).toBe('installed');
    const after = await historical.ownerQuery(
      `SELECT to_jsonb(d) AS document,(SELECT jsonb_agg(to_jsonb(o) ORDER BY revision) FROM ${historicalSchema}.invoice_observations o WHERE o.invoice_id=d.invoice_id) AS observations FROM ${historicalSchema}.invoice_documents d`,
    );
    expect(after.rows).toEqual(before.rows);
    const financialAfter = await historicalFinancialSnapshot(
      historical,
      historicalSchema,
      financialBefore,
    );
    expect(financialAfter).toEqual(financialBefore);
    const historicalInvoiceId = String(
      (before.rows[0]?.['document'] as Record<string, unknown>)['invoice_id'],
    );
    const readable = await historical.get(
      `/v1/data/invoice-documents/${historicalInvoiceId}`,
      historical.mailboxAdmin(randomUUID()),
    );
    expect(readable.status, JSON.stringify(readable.body)).toBe(200);
    expect(readable.body).toMatchObject({
      invoiceId: historicalInvoiceId,
      status: 'booked',
      sourceArtifactId: source.artifactId,
      contentSha256: source.sha256,
      booking: {
        actionId: legacy.actionId,
        providerAttemptId: legacy.providerAttemptId,
        evidenceArtifactId: legacy.receipt.artifactId,
        evidenceSha256: legacy.receipt.sha256,
      },
    });
    for (const row of retainedRevisions as Record<string, unknown>[]) {
      const revision = await historical.get(
        `/v1/agent-settings/versions/${String(row['settings_version_id'])}`,
        historical.mailboxAdmin(randomUUID()),
      );
      expect(revision.status, JSON.stringify(revision.body)).toBe(200);
      expect(revision.body).toMatchObject({
        settingsVersionId: row['settings_version_id'],
        version: row['version'],
        values: row['values'],
      });
    }
    const retained = await historical.ownerQuery(
      `SELECT invoice_id,installation_id,processing_id,result_artifact_id,attempt_id,specialization_version_id FROM ${historicalSchema}.invoice_provenance`,
    );
    expect(retained.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          invoice_id: (before.rows[0]?.['document'] as Record<string, unknown>)['invoice_id'],
          installation_id: historical.ids['installationA'],
          processing_id: admitted.body['processingId'],
          result_artifact_id: evidence.artifactId,
          attempt_id: active.attemptId,
          specialization_version_id: specialization['specializationVersionId'],
        }),
      ]),
    );
    expect(retained.rows).toHaveLength(2);
    await migrateGovernanceFixture(historical);
    const upgraded = await historical.get(
      `/v1/data/invoice-documents/${historicalInvoiceId}`,
      historical.mailboxAdmin(randomUUID()),
    );
    expect(upgraded).toEqual(readable);
    expect(
      await historicalFinancialSnapshot(historical, historicalSchema, financialBefore),
    ).toEqual(financialBefore);
  }, 120000);
});
