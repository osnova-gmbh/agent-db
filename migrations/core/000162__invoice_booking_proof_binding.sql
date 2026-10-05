-- Defense in depth: API guards do not substitute for DB checks. Exact receipt
-- and manifest bytes must match immutable provider/action commitments.
ALTER FUNCTION core.cmd_verify_invoice_booking(jsonb,text,bytea) RENAME TO verify_invoice_booking_with_canonical_action;
REVOKE ALL ON FUNCTION core.verify_invoice_booking_with_canonical_action(jsonb,text,bytea) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_verify_invoice_booking(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE material jsonb; manifest jsonb; receipt jsonb; plan jsonb; result jsonb; proof jsonb;
BEGIN
 PERFORM core.invoice_domain_attempt(p);
 IF jsonb_typeof(p->'manifestJson') IS DISTINCT FROM 'string' OR jsonb_typeof(p->'receiptJson') IS DISTINCT FROM 'string'
   OR octet_length(p->>'manifestJson') NOT BETWEEN 1 AND 1000000 OR octet_length(p->>'receiptJson') NOT BETWEEN 1 AND 1000000 THEN
   PERFORM core.fail_closed('validation_failed','exact booking evidence required'); END IF;
 material:=core.get_invoice_booking_material(p);
 IF sha256(convert_to(p->>'manifestJson','UTF8'))<>decode(material->'manifest'->>'sha256','hex')
   OR sha256(convert_to(p->>'receiptJson','UTF8'))<>decode(material->'receipt'->>'sha256','hex') THEN
   PERFORM core.fail_closed('validation_failed','booking evidence commitment'); END IF;
 BEGIN manifest:=(p->>'manifestJson')::jsonb; receipt:=(p->>'receiptJson')::jsonb;
 EXCEPTION WHEN others THEN PERFORM core.fail_closed('validation_failed','booking evidence JSON'); END;
 plan:=manifest->'plan'; result:=receipt->'result'; proof:=result->'read_back';
 IF manifest->>'schema' IS DISTINCT FROM 'invoice.action.v1' OR plan->>'operation' IS DISTINCT FROM 'voucher_assignment'
   OR plan->>'tenant_id' IS DISTINCT FROM material->>'tenantId'
   OR plan->'source'->>'content_hash' IS DISTINCT FROM material->>'contentSha256'
   OR receipt->>'schema' IS DISTINCT FROM 'invoice.provider-result.v1' OR receipt->>'action_id' IS DISTINCT FROM material->>'actionId'
   OR receipt->>'operation' IS DISTINCT FROM 'voucher_assignment' OR receipt->>'input_sha256' IS DISTINCT FROM material->>'inputSha256'
   OR result->>'action_state' IS DISTINCT FROM 'succeeded' OR coalesce(result->'dry_run','false'::jsonb)<>'false'::jsonb
   OR jsonb_typeof(proof->'source') IS DISTINCT FROM 'string' OR length(proof->>'source') NOT BETWEEN 1 AND 512 THEN
   PERFORM core.fail_closed('validation_failed','booking evidence authority'); END IF;
 IF p->>'organizationId' IS DISTINCT FROM plan->'provider'->>'lexware_organization_id'
   OR p->>'accountId' IS DISTINCT FROM plan->>'bank_account_id'
   OR p->>'voucherId' IS DISTINCT FROM plan->'voucher'->>'voucher_id' OR p->>'voucherId' IS DISTINCT FROM proof->>'voucher_id'
   OR p->>'transactionId' IS DISTINCT FROM plan->'transaction'->>'transaction_id' OR p->>'transactionId' IS DISTINCT FROM proof->>'transaction_id'
   OR p->>'currency' IS DISTINCT FROM plan->>'assignment_currency' OR p->>'currency' IS DISTINCT FROM proof->>'assigned_currency'
   OR coalesce(plan->>'assignment_amount','') !~ '^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$'
   OR coalesce(proof->>'assigned_amount','') !~ '^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$'
   OR coalesce(p->>'amount','') !~ '^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$' THEN
   PERFORM core.fail_closed('validation_failed','booking readback identity'); END IF;
 IF (p->>'amount')::numeric<>(plan->>'assignment_amount')::numeric OR (p->>'amount')::numeric<>(proof->>'assigned_amount')::numeric THEN
   PERFORM core.fail_closed('validation_failed','booking readback amount'); END IF;
 RETURN core.verify_invoice_booking_with_canonical_action(p-'manifestJson'-'receiptJson',p_key,p_hash);
END; $$;
ALTER FUNCTION core.cmd_verify_invoice_booking(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_verify_invoice_booking(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_verify_invoice_booking(jsonb,text,bytea) TO agentdb_api;
