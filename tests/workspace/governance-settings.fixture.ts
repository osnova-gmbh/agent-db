import { createHash } from 'node:crypto';
import { rfc8785 } from '../../packages/contracts/src/events.ts';
import type { GovernanceStack } from './governance-postgres.helpers.ts';
const BASE = {
  discovery: {
    tenant_id: '11111111-1111-4111-8111-111111111111',
    inbox_id: '11111111-1111-4111-8111-111111111111',
    installation_id: '11111111-1111-4111-8111-111111111111',
    namespace: 'invoice:test-account',
    connection_id: 'fixture',
    mailbox: 'finance@example.test',
    gmail_query: 'after:1790978400',
    intake_policy: null,
    start_after_epoch_seconds: 1790978400,
    mailbox_checkpoint_id: 'continuous-intake-v1',
    lexware_organization_id: '11111111-1111-4111-8111-111111111111',
    bank_account_id: '22222222-2222-4222-8222-222222222222',
    reconciliation_target: 'bank_transactions',
    processing_mode: 'financial',
    provider_account_alias: 'lexware-test',
    browser_profile_alias: 'chrome-test',
    financial_policy_sha256: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    model_provider: 'openrouter',
    model_identity: 'fixture-model',
    model_endpoint: 'https://openrouter.ai/api/v1',
    interpretation_limits: {
      max_pages: 10,
      max_input_chars: 48000,
      max_output_chars: 8192,
      max_attempts: 2,
      per_attempt_timeout_seconds: 90,
      total_timeout_seconds: 180,
    },
    interpretation_reasoning_max_tokens: 0,
    matching_policy_sha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    processor_version: 'fixture-1',
    max_artifact_bytes: 5000000,
    max_attempts: 3,
    retry_delay_seconds: 60,
    poll_interval_seconds: 300,
    scan_generation: 1,
  },
  matching: {
    payables: {
      allowed_currencies: ['EUR', 'USD'],
      match_score_threshold: '0.72',
      ambiguous_margin: '0.08',
      max_candidates: 100,
      max_name_similarity: '0.85',
      invoice_date_tolerance_days: 14,
      include_in_flight: true,
      voucher_window_days: 120,
      feature_weights: {
        invoice_number: '0.35',
        amount_currency: '0.30',
        supplier_identity: '0.20',
        date_proximity: '0.10',
        name_similarity: '0.05',
      },
    },
    transactions: {
      allowed_currencies: ['EUR', 'USD'],
      match_score_threshold: '0.72',
      ambiguous_margin: '0.08',
      max_candidates: 100,
      max_name_similarity: '0.85',
      invoice_date_tolerance_days: 14,
      allow_interchangeable_transactions: true,
      max_fetch_items: 100,
      max_fetch_pages: 2,
      transaction_window_days: 14,
      amount_coarse_band_ratio: '0.10',
      require_audited_fx_for_cross_currency: true,
      card_markup_tolerance_ratio: '0.035',
      expected_account_ids: ['22222222-2222-4222-8222-222222222222'],
      feature_weights: {
        reference_purpose: '0.35',
        amount_currency: '0.30',
        counterparty_identity: '0.15',
        date_proximity: '0.10',
        name_similarity: '0.05',
        account_identity: '0.05',
      },
    },
  },
  financial: {
    lexware_organization_id: '11111111-1111-4111-8111-111111111111',
    invoice_currency: 'USD',
    payment_currency: 'EUR',
    max_invoice_amount: '160.00',
    category_id: null,
    tax_type: null,
    tax_rate_percent: null,
    tax_amount_mode: null,
    allowed_suppliers: [],
    use_collective_contact: false,
    contact_id: null,
    general_supplier_mode: true,
    approval: {
      tenant_id: '11111111-1111-4111-8111-111111111111',
      lexware_organization_id: '11111111-1111-4111-8111-111111111111',
      credential_account: 'lexware-test',
      browser_profile_alias: 'chrome-test',
      connection_id: 'fixture',
      mailbox_id: 'finance@example.test',
      accounting_mode: 'invoice_derived',
      supplier: null,
      contact_id: null,
      category_id: null,
      bank_account_id: '22222222-2222-4222-8222-222222222222',
      invoice_currency: null,
      max_source_amount: '160.00',
      max_bookkeeping_amount: '150.03',
      min_bookkeeping_ratio: '0.70',
      max_bookkeeping_ratio: '1.10',
      max_fx_markup_ratio: '0.035',
      tax_rate_percent: null,
      tax_amount_mode: 'zero',
    },
  },
};
export function settingsValues(stack: GovernanceStack) {
  const values = structuredClone(BASE);
  values.discovery.tenant_id = stack.ids['tenantA']!;
  values.discovery.installation_id = stack.ids['installationA']!;
  values.discovery.inbox_id = stack.ids['inboxA'] ?? values.discovery.inbox_id;
  values.financial.approval.tenant_id = stack.ids['tenantA']!;
  return values;
}
export function financialFacts() {
  return {
    operation: 'voucher_ingestion',
    source_amount: '160.00',
    source_currency: 'USD',
    bookkeeping_amount: '142.68',
    bookkeeping_currency: 'EUR',
    bank_account_id: '22222222-2222-4222-8222-222222222222',
    organization_id: '11111111-1111-4111-8111-111111111111',
    credential_account: 'lexware-test',
    browser_profile_alias: 'chrome-test',
    connection_id: 'fixture',
    mailbox_id: 'finance@example.test',
    matched: true,
    match_score: '0.99',
    match_margin: '0.10',
    match_reason: 'unique_candidate',
  };
}

type Commitment = { artifactId: unknown; sha256: unknown; byteLength: unknown; mediaType: unknown };
export function financialResult(
  source: Commitment,
  extraction: Commitment,
  facts = financialFacts(),
) {
  const summary = (item: Commitment, kind: string) => ({
    artifact_id: item.artifactId,
    content_hash: item.sha256,
    byte_count: item.byteLength,
    mime_type: item.mediaType,
    kind,
  });
  const span = { page: 1, quote: 'test fixture', start_offset: 0, end_offset: 12 };
  const observed = (value: string) => ({ state: 'observed', value, evidence: span });
  const unavailable = { state: 'not_observed', reason: 'not_present' };
  return {
    artifact: {
      artifact_id: source.artifactId,
      mime_type: source.mediaType,
      content_hash: source.sha256,
    },
    content_hash: source.sha256,
    outcome: facts.matched ? 'matched' : 'unmatched',
    invoice: {
      supplier: observed('Fixture Supplier'),
      invoice_number: observed('FIX-01'),
      invoice_date: observed('2026-10-01'),
      due_date: unavailable,
      gross_amount: observed(facts.source_amount),
      net_amount: unavailable,
      tax_amount: unavailable,
      currency: observed(facts.source_currency),
      vat_id: unavailable,
      iban: unavailable,
      purchase_order_reference: unavailable,
    },
    validation_issues: [],
    candidates: [],
    candidate_summaries: [],
    decision: null,
    transaction_candidates: [
      {
        rank: 1,
        summary: {
          transaction_id: 'fixture-transaction',
          counterparty_name: 'Fixture Supplier',
          transaction_date: '2026-10-01',
          value_date: null,
          signed_amount: '-' + facts.bookkeeping_amount,
          open_amount: facts.bookkeeping_amount,
          purpose: 'fixture',
          currency: facts.bookkeeping_currency,
          account_name: 'fixture',
          booking_state: 'unassigned',
        },
        total_score: facts.match_score,
        hard_gates_passed: true,
        features: [],
        fx_evidence: null,
      },
    ],
    transaction_decision: {
      chosen_transaction_id: 'fixture-transaction',
      top_margin: facts.match_margin,
      reason_codes: [
        facts.match_reason === 'interchangeable_transactions'
          ? 'interchangeable_transactions'
          : 'matched_unique',
      ],
      fx_evidence: null,
    },
    warnings: [],
    failure_code: null,
    failure_message: null,
    failure_retryable: false,
    skip_reason_code: null,
    source_artifact: summary(source, 'source'),
    extraction_artifact: summary(extraction, 'extraction'),
    result_artifact: null,
  };
}
export function financialManifest(
  tenantId: string,
  source: Commitment,
  extraction: Commitment,
  result: Commitment,
  facts = financialFacts(),
) {
  const plan = {
    plan_id: 'fixture-plan',
    client_operation_id: 'fixture-operation',
    expires_at: '2026-10-10T00:00:00+00:00',
    tenant_id: tenantId,
    operation: facts.operation,
    source: {
      connection_id: facts.connection_id,
      mailbox_id: facts.mailbox_id,
      message_id: 'fixture-message',
      artifact_id: source.artifactId,
      content_hash: source.sha256,
      source_hash: source.sha256,
    },
    provider: {
      provider: 'lexware',
      lexware_organization_id: facts.organization_id,
      public_api_credential_ref: facts.credential_account,
      browser_profile_ref: facts.browser_profile_alias,
      browser_organization_id: facts.organization_id,
    },
    invoice_number: 'FIX-01',
    invoice_date: '2026-10-01',
    supplier: 'Fixture Supplier',
    gross_amount: facts.bookkeeping_amount,
    currency: facts.bookkeeping_currency,
    no_match_evidence: [],
    payload_summary: {
      gross_amount: facts.bookkeeping_amount,
      currency: facts.bookkeeping_currency,
    },
  };
  return {
    schema: 'invoice.action.v1',
    plan,
    plan_sha256: createHash('sha256').update(rfc8785(plan)).digest('hex'),
    source,
    extraction,
    processing_result: result,
  };
}
