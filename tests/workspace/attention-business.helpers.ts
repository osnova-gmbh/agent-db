import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';

/** Isolated provider-projection fixture; never calls a real financial provider. */
export async function attentionInvoice(stack: GovernanceStack, source: string, sourceId: string) {
  const seed = randomUUID();
  const request = await processingFixture(stack).admission(seed);
  request.intake.source = source;
  const claim = await stack.post(
    `/v1/mailbox-sources/${sourceId}/attachment-claims`,
    {},
    stack.ada(randomUUID()),
  );
  expect(claim.status, JSON.stringify(claim.body)).toBe(201);
  request.intake.externalEventId = String(claim.body['eventId']);
  Object.assign(request.intake, {
    sourceMetadata: {
      mailbox: 'accounts@example.test',
      messageId: 'abc123',
      subject: 'Invoice for October',
    },
  });
  const admitted = await stack.post(
    `/v1/mailbox-sources/${sourceId}/attachments/${String(claim.body['jobId'])}/admit`,
    { deliveryGeneration: claim.body['deliveryGeneration'], admission: request },
    stack.ada(seed),
  );
  expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
  const complete = await stack.post(
    `/v1/mailbox-sources/${sourceId}/attachments/${String(claim.body['jobId'])}/complete`,
    { deliveryGeneration: claim.body['deliveryGeneration'] },
    stack.ada(randomUUID()),
  );
  expect(complete.status, JSON.stringify(complete.body)).toBe(200);
  const tenant = stack.ids.tenantA!;
  const schema = `tenant_t_${tenant.replaceAll('-', '')}`;
  const invoice = randomUUID(),
    specialization = randomUUID(),
    action = randomUUID(),
    attempt = randomUUID();
  const receipt = await finalizeArtifactViaApi(
    stack,
    JSON.stringify({
      schema: 'invoice.provider-result.v1',
      action_id: action,
      result: { action_state: 'succeeded', dry_run: false },
    }),
    randomUUID(),
    { mediaType: 'application/json' },
  );
  const processing = String(admitted.body['processingId']);
  const artifact = request.sourceArtifactId,
    sha = request.contentSha256;
  await stack.ownerQuery(`DO $fixture$ BEGIN
    PERFORM core.begin_request('tenant','${tenant}','${stack.ids.ada}',gen_random_uuid(),gen_random_uuid(),NULL);
    INSERT INTO core.tenant_domain_schemas(tenant_id,schema_name) VALUES('${tenant}','${schema}') ON CONFLICT DO NOTHING;
    PERFORM core.install_invoice_v1_domain('${tenant}','${schema}');
    INSERT INTO core.agent_specialization_versions(tenant_id,installation_id,specialization_version_id,specialization_key,module_key,version,contract,content_sha256,actor_principal_id)
    SELECT '${tenant}','${stack.ids.installationA}','${specialization}','fixture.invoice','cogit.invoice.v1',coalesce(max(version),0)+1,'{}',decode('${sha}','hex'),'${stack.ids.ada}' FROM core.agent_specialization_versions WHERE tenant_id='${tenant}' AND installation_id='${stack.ids.installationA}';
    INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES('${tenant}','${invoice}','invoice_document',1),('${tenant}','${action}','action',1);
    INSERT INTO ${schema}.invoice_documents(tenant_id,invoice_id,installation_id,specialization_version_id,processing_id,source_artifact_id,content_sha256,result_artifact_id,result_sha256,supplier,invoice_number,invoice_date,gross_amount,currency,status,extensions,version)
    VALUES('${tenant}','${invoice}','${stack.ids.installationA}','${specialization}','${processing}','${artifact}',decode('${sha}','hex'),'${artifact}',decode('${sha}','hex'),'Cloudflare','INV-TEST','2026-10-23',160,'USD','review_required','{}',1);
    INSERT INTO core.actions(tenant_id,action_id,lifecycle,provider,credential_account,operation,idempotency_key,principal_id,input_sha256)
    VALUES('${tenant}','${action}','succeeded','lexware','fixture','voucher_assignment','${seed}','${stack.ids.ada}',decode('${sha}','hex'));
    INSERT INTO core.action_attempts(tenant_id,attempt_id,action_id,generation,kind,lifecycle,outcome)
    VALUES('${tenant}','${attempt}','${action}',1,'dispatch','succeeded','applied');
    INSERT INTO core.action_evidence_artifacts VALUES('${tenant}','${action}','${attempt}','${receipt.artifactId}');
    UPDATE core.processing_items SET state='review_required',reason_code='provider_lookup_retryable' WHERE processing_id='${processing}';
  END $fixture$`);
  async function book(proof = true) {
    const event = randomUUID();
    await stack.ownerQuery(`DO $fixture$ BEGIN
      PERFORM core.begin_request('tenant','${tenant}','${stack.ids.ada}',gen_random_uuid(),gen_random_uuid(),NULL);
      UPDATE core.processing_items SET state='completed',reason_code='invoice_assignment_verified',version=version+1 WHERE processing_id='${processing}';
      ${
        proof
          ? `UPDATE ${schema}.invoice_documents SET status='booked',version=version+1 WHERE invoice_id='${invoice}';
      INSERT INTO ${schema}.invoice_matches(tenant_id,installation_id,invoice_id,action_id,provider_attempt_id,evidence_artifact_id,evidence_sha256,provider,organization_id,account_id,transaction_id,voucher_id,amount,currency)
      VALUES('${tenant}','${stack.ids.installationA}','${invoice}','${action}','${attempt}','${receipt.artifactId}',decode('${receipt.sha256}','hex'),'lexware','fixture-org','fixture-account','${seed}','${randomUUID()}',143.07,'EUR');`
          : ''
      }
      PERFORM core.append_event('${tenant}','${event}','invoice.booking_verified',jsonb_build_object('invoiceId','${invoice}','installationId','${stack.ids.installationA}','actionId','${action}','providerAttemptId','${attempt}','evidenceArtifactId','${receipt.artifactId}','evidenceSha256','${receipt.sha256}'),NULL,NULL,core.tenant_audit_stream_id('${tenant}'),'fixture:${event}',NULL,NULL);
    END $fixture$`);
    return event;
  }
  return { invoice, processing, book, schema };
}
