import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { claimDispatch } from './work-lineage-settlement-kind.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';

describe('tenant invoice module and specialization', () => {
  let stack: GovernanceStack;
  let specialization: Record<string, unknown>;
  let invoice: Record<string, unknown>;
  let active: Record<string, unknown>;
  let processing: Record<string, unknown>;
  let evidence: Record<string, unknown>;
  let schema: string;
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  beforeAll(async () => {
    stack = await startGovernanceStack('schema', 18268);
    await stack.ownerQuery(
      "UPDATE core.memberships SET role_name='tenant_admin' WHERE principal_id IN ($1::uuid,$2::uuid)",
      [stack.ids['ada'], stack.ids['bev']],
    );
  }, 240000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('registers 100 immutable logical specializations in one tenant schema with CAS and replay', async () => {
    for (let n = 0; n < 100; n++) {
      const body = {
        installationId: stack.ids['installationA'],
        specializationKey: 'invoice.specialization-' + n,
        moduleKey: 'cogit.invoice.v1',
        expectedVersion: n,
        extensionFields: [{ name: 'cost_center', type: 'string', maxLength: 64 }],
      };
      const created = await stack.post(
        '/v1/agent-specializations',
        body,
        stack.ada('specialization-' + n),
      );
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      specialization = created.body;
      if (n === 0) {
        const replay = await stack.post(
          '/v1/agent-specializations',
          body,
          stack.ada('specialization-' + n),
        );
        expect(replay.body['specializationVersionId']).toBe(
          created.body['specializationVersionId'],
        );
        expect(
          (await stack.post('/v1/agent-specializations', body, stack.ada('stale-specialization')))
            .status,
        ).toBe(409);
      }
    }
    schema = String(specialization['schemaName']);
    const catalog = await stack.post(
      '/v1/agent-specializations/catalog',
      { installationId: stack.ids['installationA'] },
      stack.ada('domain-catalog'),
    );
    expect(catalog.status, JSON.stringify(catalog.body)).toBe(200);
    expect(catalog.body['tables']).toHaveLength(3);
    const columns = (
      catalog.body['tables'] as Array<{ tableName: string; columns: Record<string, unknown> }>
    ).find((t) => t.tableName === 'invoice_documents')!.columns;
    expect(columns['gross_amount']).toMatchObject({ sqlType: 'numeric(18,4)', nullable: false });
    expect(schema).toMatch(/^tenant_t_[0-9a-f]{32}$/);
    expect(
      (
        await stack.ownerQuery(
          "SELECT count(*)::int AS n FROM pg_namespace WHERE nspname LIKE 'tenant_t_%'",
        )
      ).rows[0]['n'],
    ).toBe(1);
    expect(
      (await stack.ownerQuery('SELECT count(*)::int AS n FROM core.agent_specialization_versions'))
        .rows[0]['n'],
    ).toBe(100);
    expect(
      (
        await stack.ownerQuery(
          "SELECT count(*)::int AS n FROM core.events WHERE type_key='agent.specialization_activated'",
        )
      ).rows[0]['n'],
    ).toBe(100);
    await expect(
      stack.ownerQuery('DELETE FROM core.agent_specialization_versions'),
    ).rejects.toThrow();
    const denied = await stack.post(
      '/v1/agent-specializations/lookup',
      { installationId: stack.ids['installationA'] },
      stack.bev('cross-tenant-specialization'),
    );
    expect(denied.status).toBe(404);
    const invalid = await stack.post(
      '/v1/agent-specializations',
      {
        installationId: stack.ids['installationA'],
        specializationKey: 'invoice;DROP SCHEMA',
        moduleKey: 'cogit.invoice.v1',
        expectedVersion: 100,
        extensionFields: [],
      },
      stack.ada('bad-specialization'),
    );
    expect(invalid.status).toBe(400);
  }, 120000);

  it('projects validated invoice fields through a fenced attempt, with concurrent dedup and immutable revisions', async () => {
    const source = await finalizeArtifactViaApi(
      stack,
      'invoice-domain-source-' + randomUUID(),
      'domain-source',
    );
    const input = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ sourceArtifactId: source.artifactId }),
      'domain-input',
    );
    const admitted = await stack.post(
      '/v1/processing-items/admit',
      {
        namespace: 'invoice-domain-test',
        installationId: stack.ids['installationA'],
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
          externalEventId: 'domain-invoice-' + randomUUID(),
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
      stack.ada('domain-admit'),
    );
    expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
    expect(admitted.body['inputArtifactId']).toBe(input.artifactId);
    processing = admitted.body;
    const duplicateInput = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({
        sourceArtifactId: source.artifactId,
        specializationVersionId: randomUUID(),
      }),
      'domain-duplicate-input',
    );
    const duplicate = await stack.post(
      '/v1/processing-items/admit',
      {
        namespace: 'invoice-domain-test',
        installationId: stack.ids['installationA'],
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
          externalEventId: 'domain-duplicate-' + randomUUID(),
          artifactId: duplicateInput.artifactId,
          artifact: {
            sha256: duplicateInput.sha256,
            byteLength: duplicateInput.byteLength,
            mediaType: duplicateInput.mediaType,
            classification: duplicateInput.classification,
          },
          sourceType: 'test.document',
        },
      },
      stack.ada('domain-duplicate-admit'),
    );
    expect(duplicate.status, JSON.stringify(duplicate.body)).toBe(202);
    expect(duplicate.body).toMatchObject({
      processingId: processing['processingId'],
      inputArtifactId: input.artifactId,
    });
    const canonicalLookup = await stack.post(
      '/v1/processing-items/lookup',
      { namespace: 'invoice-domain-test', contentSha256: source.sha256 },
      stack.ada('domain-canonical-input-lookup'),
    );
    expect(canonicalLookup.status, JSON.stringify(canonicalLookup.body)).toBe(200);
    expect(canonicalLookup.body['inputArtifactId']).toBe(input.artifactId);
    const canonicalRead = await stack.get(
      '/v1/processing-items/' + processing['processingId'],
      stack.ada('domain-canonical-input-read'),
    );
    expect(canonicalRead.status, JSON.stringify(canonicalRead.body)).toBe(200);
    expect(canonicalRead.body['inputArtifactId']).toBe(input.artifactId);
    const foreignRead = await stack.get(
      '/v1/processing-items/' + processing['processingId'],
      stack.bev('domain-canonical-input-foreign'),
    );
    expect(foreignRead.status).toBe(404);
    const claim = await claimDispatch(stack, String(processing['dispatchId']), 'domain-claim');
    expect(claim.status, JSON.stringify(claim.body)).toBe(201);
    active = claim.body;
    const auth = (key: string) => stack.workerAttempt(String(active['token']), key);
    const execution = await stack.post(
      `/v1/worker/attempts/${active['attemptId']}/executions`,
      { generation: active['generation'] },
      auth('domain-exec'),
    );
    evidence = (
      await stack.post(
        `/v1/worker/executions/${execution.body['executionId']}/artifacts`,
        {
          generation: active['generation'],
          mediaType: 'application/json',
          content: JSON.stringify({ invoice: 'validated-domain-evidence' }),
        },
        auth('domain-evidence'),
      )
    ).body;
    const lookup = await stack.post(
      `/v1/worker/attempts/${active['attemptId']}/invoice-documents/lookup`,
      { generation: active['generation'], processingId: processing['processingId'] },
      auth('domain-empty'),
    );
    expect(lookup.status, JSON.stringify(lookup.body)).toBe(200);
    expect(lookup.body['invoice']).toBeNull();
    const body = {
      generation: active['generation'],
      processingId: processing['processingId'],
      specializationVersionId: specialization['specializationVersionId'],
      expectedVersion: 0,
      resultArtifactId: evidence['artifactId'],
      resultSha256: evidence['sha256'],
      invoice: {
        supplier: 'Cloudflare',
        invoiceNumber: 'IN82079404',
        invoiceDate: '2026-10-03',
        grossAmount: '160.00',
        currency: 'USD',
      },
      status: 'matched',
      extensions: { cost_center: 'platform' },
    };
    const results = await Promise.all(
      [1, 2].map((n) =>
        stack.post(
          `/v1/worker/attempts/${active['attemptId']}/invoice-documents`,
          body,
          auth('domain-put-' + n),
        ),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    invoice = results.find((r) => r.status === 200)!.body;
    const read = await stack.get(
      '/v1/invoice-documents/' + invoice['invoiceId'],
      stack.ada('domain-read'),
    );
    expect(read.body['invoice']).toMatchObject({ grossAmount: '160.0000', currency: 'USD' });
    expect(
      (await stack.get('/v1/invoice-documents/' + invoice['invoiceId'], stack.bev('domain-cross')))
        .status,
    ).toBe(404);
    for (const changes of [
      { extensions: { unknown: 1 } },
      { resultArtifactId: randomUUID() },
      { invoice: { ...body.invoice, grossAmount: '-1' } },
      { invoice: { ...body.invoice, currency: 'eur' } },
    ]) {
      const rejected = await stack.post(
        `/v1/worker/attempts/${active['attemptId']}/invoice-documents`,
        { ...body, expectedVersion: 1, ...changes },
        auth('domain-invalid-' + randomUUID()),
      );
      expect([400, 404]).toContain(rejected.status);
    }
    expect(
      (await stack.ownerQuery(`SELECT count(*)::int AS n FROM ${schema}.invoice_observations`))
        .rows[0]['n'],
    ).toBe(1);
    await expect(stack.ownerQuery(`DELETE FROM ${schema}.invoice_observations`)).rejects.toThrow();
    await expect(
      stack.ownerQuery(`SET ROLE agentdb_api; SELECT * FROM ${schema}.invoice_documents`),
    ).rejects.toThrow();
    await stack.ownerQuery('RESET ROLE');
    await expect(
      stack.ownerQuery(`SET ROLE agentdb_api; CREATE TABLE ${schema}.unauthorized (id integer)`),
    ).rejects.toThrow();
    await stack.ownerQuery('RESET ROLE');
    await expect(
      stack.ownerQuery(
        `SET ROLE agentdb_api; UPDATE ${schema}.invoice_documents SET status='booked'`,
      ),
    ).rejects.toThrow();
    await stack.ownerQuery('RESET ROLE');
  });

  it('reads every immutable observation using bounded revision-keyset pages', async () => {
    const endpoint = `/v1/invoice-documents/${invoice['invoiceId']}/history`;
    const auth = (key: string) => stack.workerAttempt(String(active['token']), key);
    for (let revision = 2; revision <= 104; revision++) {
      const observed = await stack.post(
        `/v1/worker/attempts/${active['attemptId']}/invoice-documents`,
        {
          generation: active['generation'],
          processingId: processing['processingId'],
          specializationVersionId: specialization['specializationVersionId'],
          expectedVersion: revision - 1,
          resultArtifactId: evidence['artifactId'],
          resultSha256: evidence['sha256'],
          invoice: {
            supplier: 'Cloudflare',
            invoiceNumber: 'IN82079404',
            invoiceDate: '2026-10-03',
            grossAmount: '160.00',
            currency: 'USD',
          },
          status: 'matched',
          extensions: { cost_center: 'observation-' + revision },
        },
        auth('history-observation-' + revision),
      );
      expect(observed.status, JSON.stringify(observed.body)).toBe(200);
      invoice = observed.body;
    }
    const first = await stack.get(endpoint, stack.ada('history-first'));
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body['observations']).toHaveLength(100);
    expect(first.body).toMatchObject({ hasMore: true, nextAfterRevision: 100 });
    const second = await stack.post(
      endpoint,
      { afterRevision: first.body['nextAfterRevision'], limit: 3 },
      stack.ada('history-second'),
    );
    expect(second.status, JSON.stringify(second.body)).toBe(200);
    expect(
      (second.body['observations'] as Array<{ revision: number }>).map((o) => o.revision),
    ).toEqual([101, 102, 103]);
    expect(second.body).toMatchObject({ hasMore: true, nextAfterRevision: 103 });
    const last = await stack.post(
      endpoint,
      { afterRevision: second.body['nextAfterRevision'] },
      stack.ada('history-last'),
    );
    expect(last.status, JSON.stringify(last.body)).toBe(200);
    expect(
      (last.body['observations'] as Array<{ revision: number }>).map((o) => o.revision),
    ).toEqual([104]);
    expect(last.body).toMatchObject({ hasMore: false, nextAfterRevision: null });
    const empty = await stack.post(endpoint, { afterRevision: 104 }, stack.ada('history-empty'));
    expect(empty.body).toMatchObject({ observations: [], hasMore: false, nextAfterRevision: null });
    expect((await stack.post(endpoint, {}, stack.bev('history-cross-tenant'))).status).toBe(404);
    for (const body of [{ limit: 101 }, { afterRevision: -1 }, { tenantId: stack.ids['tenantA'] }])
      expect(
        (await stack.post(endpoint, body, stack.ada('bad-history-' + randomUUID()))).status,
      ).toBe(400);
  }, 120000);

  it('books only canonical applied assignment proof bound to original PDF and exact transaction', async () => {
    const actionId = randomUUID();
    const providerAttemptId = randomUUID();
    const plan = {
      operation: 'voucher_assignment',
      tenant_id: stack.ids['tenantA'],
      source: { content_hash: processing['contentSha256'] },
      provider: { lexware_organization_id: 'org-1' },
      bank_account_id: 'account-1',
      voucher: { voucher_id: 'voucher-1' },
      transaction: { transaction_id: 'transaction-1' },
      assignment_amount: '142.68',
      assignment_currency: 'EUR',
    };
    const manifestJson = JSON.stringify({ schema: 'invoice.action.v1', plan });
    const inputSha256 = hash(manifestJson);
    const receiptJson = JSON.stringify({
      schema: 'invoice.provider-result.v1',
      action_id: actionId,
      operation: 'voucher_assignment',
      input_sha256: inputSha256,
      result: {
        action_state: 'succeeded',
        dry_run: false,
        read_back: {
          voucher_id: 'voucher-1',
          transaction_id: 'transaction-1',
          assigned_amount: '142.68',
          assigned_currency: 'EUR',
          source: 'verified-fixture-readback',
        },
      },
    });
    const manifest = await finalizeArtifactViaApi(stack, manifestJson, 'booking-manifest', {
      mediaType: 'application/json',
    });
    const receipt = await finalizeArtifactViaApi(stack, receiptJson, 'booking-receipt', {
      mediaType: 'application/json',
    });
    // Fixture builds canonical provider authority; no live provider is involved.
    await stack.ownerQuery(
      "INSERT INTO core.provider_operations(provider,operation,idempotent,has_status_lookup) VALUES('lexware','voucher_assignment',false,true) ON CONFLICT DO NOTHING",
    );
    await stack.ownerQuery(
      "INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES($1,$2,'action',1)",
      [stack.ids['tenantA'], actionId],
    );
    await stack.ownerQuery(
      "INSERT INTO core.actions(tenant_id,action_id,provider,credential_account,operation,idempotency_key,principal_id,risk_class,input_sha256,input_artifact_id,lifecycle) VALUES($1,$2,'lexware','account','voucher_assignment',$3,$4,'low',decode($5,'hex'),$6,'succeeded')",
      [
        stack.ids['tenantA'],
        actionId,
        randomUUID(),
        stack.ids['agent'],
        inputSha256,
        manifest.artifactId,
      ],
    );
    await stack.ownerQuery('INSERT INTO core.action_work_bindings VALUES($1,$2,$3)', [
      stack.ids['tenantA'],
      actionId,
      processing['workItemId'],
    ]);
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
    const command = {
      generation: active['generation'],
      expectedVersion: invoice['version'],
      actionId,
      evidenceArtifactId: receipt.artifactId,
      provider: 'lexware',
      organizationId: 'org-1',
      accountId: 'account-1',
      transactionId: 'transaction-1',
      voucherId: 'voucher-1',
      amount: '142.68',
      currency: 'EUR',
    };
    const path = `/v1/worker/attempts/${active['attemptId']}/invoice-documents/${invoice['invoiceId']}/booking`;
    const databaseBody = {
      ...command,
      attemptId: active['attemptId'],
      invoiceId: invoice['invoiceId'],
      manifestJson,
      receiptJson,
    };
    for (const changes of [
      { transactionId: 'fabricated' },
      { receiptJson: receiptJson + ' ' },
      { manifestJson: undefined },
    ]) {
      await expect(
        stack.ownerQuery(
          `WITH request_context AS MATERIALIZED (
             SELECT core.begin_request('worker',NULL,$1::uuid,gen_random_uuid(),gen_random_uuid(),$2::uuid)
           ) SELECT core.cmd_verify_invoice_booking($3::jsonb,$4,sha256(convert_to($3::text,'UTF8')))
             FROM request_context`,
          [
            stack.ids['worker1'],
            active['attemptId'],
            JSON.stringify({ ...databaseBody, ...changes }),
            'database-proof-' + randomUUID(),
          ],
        ),
      ).rejects.toThrow('validation_failed');
    }
    const forged = await stack.post(
      path,
      { ...command, transactionId: 'fabricated' },
      stack.workerAttempt(String(active['token']), 'book-forged'),
    );
    expect(forged.status, JSON.stringify(forged.body)).toBe(400);
    expect(
      (await stack.ownerQuery(`SELECT status FROM ${schema}.invoice_documents`)).rows[0]['status'],
    ).toBe('matched');
    expect(
      (
        await stack.ownerQuery(
          "SELECT count(*)::int AS n FROM core.events WHERE type_key='invoice.booking_verified'",
        )
      ).rows[0]['n'],
    ).toBe(0);
    const direct = await stack.post(
      path,
      { ...command, receiptJson },
      stack.workerAttempt(String(active['token']), 'book-extra-proof'),
    );
    expect(direct.status).toBe(400);
    const booked = await stack.post(
      path,
      command,
      stack.workerAttempt(String(active['token']), 'book-confirmed'),
    );
    expect(booked.status, JSON.stringify(booked.body)).toBe(200);
    expect(booked.body['status']).toBe('booked');
    expect(booked.body['booking']).toMatchObject({
      actionId,
      transactionId: 'transaction-1',
      voucherId: 'voucher-1',
      amount: '142.6800',
    });
    const replay = await stack.post(
      path,
      command,
      stack.workerAttempt(String(active['token']), 'book-confirmed'),
    );
    expect(replay.body['version']).toBe(booked.body['version']);
    expect(
      (await stack.ownerQuery(`SELECT count(*)::int AS n FROM ${schema}.invoice_matches`)).rows[0][
        'n'
      ],
    ).toBe(1);
    expect(
      (
        await stack.ownerQuery(
          "SELECT count(*)::int AS n FROM core.events WHERE type_key='invoice.booking_verified'",
        )
      ).rows[0]['n'],
    ).toBe(1);
    await expect(stack.ownerQuery(`DELETE FROM ${schema}.invoice_matches`)).rejects.toThrow();
    await stack.expireFixtureAttempt(String(active['attemptId']));
    const stale = await stack.post(
      `/v1/worker/attempts/${active['attemptId']}/invoice-documents/lookup`,
      { generation: active['generation'], processingId: processing['processingId'] },
      stack.workerAttempt(String(active['token']), 'stale-domain-read'),
    );
    expect([401, 409]).toContain(stale.status);
  });

  it('keeps two tenants and two agents isolated, even in the same physical tenant domain', async () => {
    // Cam already has one fixture membership. Reuse its mapped identity rather
    // than creating an ambiguous duplicate membership for the same tenant.
    await stack.ownerQuery("UPDATE core.principals SET kind='agent' WHERE principal_id=$1", [
      stack.ids['cam'],
    ]);
    const definition = randomUUID();
    const version = randomUUID();
    await stack.ownerQuery(
      "INSERT INTO core.agent_definitions(definition_id,publisher_id,stable_key,display_name,status) SELECT $1,publisher_id,'invoice-specialized-other','Other specialization','active' FROM core.agent_definitions LIMIT 1",
      [definition],
    );
    await stack.ownerQuery(
      "INSERT INTO core.agent_versions(version_id,definition_id,version_label,executable_sha256,manifest_sha256,status) SELECT $1,$2,'1.0.0',executable_sha256,manifest_sha256,'published' FROM core.agent_versions LIMIT 1",
      [version, definition],
    );
    const other = await stack.post(
      '/v1/admin/installations',
      {
        tenantId: stack.ids['tenantA'],
        definitionId: definition,
        versionId: version,
        agentPrincipalId: stack.ids['cam'],
      },
      platformHeaders('domain-other-installation'),
    );
    expect(other.status, JSON.stringify(other.body)).toBe(201);
    const registered = await stack.post(
      '/v1/agent-specializations',
      {
        installationId: other.body['installationId'],
        specializationKey: 'invoice.other',
        moduleKey: 'cogit.invoice.v1',
        expectedVersion: 0,
        extensionFields: [],
      },
      stack.ada('domain-other-contract'),
    );
    expect(registered.status).toBe(201);
    expect(registered.body['schemaName']).toBe(schema);
    const cam = {
      authorization: 'Bearer cam',
      'idempotency-key': 'cam-other',
      'x-agentdb-correlation-id': randomUUID(),
    };
    expect((await stack.get('/v1/invoice-documents/' + invoice['invoiceId'], cam)).status).toBe(
      404,
    );
    expect(
      (
        await stack.post(
          '/v1/agent-specializations/lookup',
          { installationId: other.body['installationId'] },
          cam,
        )
      ).status,
    ).toBe(200);
    const route = await stack.ownerQuery(
      'SELECT definition_id,version_id FROM core.agent_installations WHERE tenant_id=$1 AND installation_id=$2',
      [stack.ids['tenantA'], stack.ids['installationA']],
    );
    const beta = await stack.post(
      '/v1/admin/installations',
      {
        tenantId: stack.ids['tenantB'],
        definitionId: route.rows[0]['definition_id'],
        versionId: route.rows[0]['version_id'],
        agentPrincipalId: stack.ids['agent'],
      },
      platformHeaders('domain-beta-installation'),
    );
    expect(beta.status).toBe(201);
    const betaContract = await stack.post(
      '/v1/agent-specializations',
      {
        installationId: beta.body['installationId'],
        specializationKey: 'invoice.beta',
        moduleKey: 'cogit.invoice.v1',
        expectedVersion: 0,
        extensionFields: [],
      },
      stack.bev('domain-beta-contract'),
    );
    expect(betaContract.status).toBe(201);
    expect(betaContract.body['schemaName']).not.toBe(schema);
    expect(
      (
        await stack.ownerQuery(
          "SELECT count(*)::int AS n FROM pg_namespace WHERE nspname LIKE 'tenant_t_%'",
        )
      ).rows[0]['n'],
    ).toBe(2);
  });
});
