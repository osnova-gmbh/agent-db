import { parseVerifyInvoiceBookingRequest } from './domain.ts';
import { HttpCommandError } from '../../../../services/api/src/errors.ts';

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new HttpCommandError('validation_failed', 'invoice booking evidence');
  return value as Record<string, unknown>;
}
function money(value: unknown): bigint {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,13})(\.[0-9]{1,4})?$/.test(value))
    throw new HttpCommandError('validation_failed', 'invoice booking amount');
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole!) * 10000n + BigInt(fraction.padEnd(4, '0'));
}
export function verifyInvoiceBookingEvidence(
  body: ReturnType<typeof parseVerifyInvoiceBookingRequest>,
  material: Record<string, unknown>,
  manifest: Record<string, unknown>,
  receipt: Record<string, unknown>,
): void {
  const plan = record(manifest['plan']);
  const result = record(receipt['result']);
  const proof = record(result['read_back']);
  const voucher = record(plan['voucher']);
  const transaction = record(plan['transaction']);
  const provider = record(plan['provider']);
  const source = record(plan['source']);
  if (
    manifest['schema'] !== 'invoice.action.v1' ||
    plan['operation'] !== 'voucher_assignment' ||
    plan['tenant_id'] !== material['tenantId'] ||
    source['content_hash'] !== material['contentSha256'] ||
    receipt['schema'] !== 'invoice.provider-result.v1' ||
    receipt['action_id'] !== material['actionId'] ||
    receipt['operation'] !== 'voucher_assignment' ||
    receipt['input_sha256'] !== material['inputSha256'] ||
    result['action_state'] !== 'succeeded' ||
    (result['dry_run'] ?? false) !== false ||
    typeof proof['source'] !== 'string' ||
    !proof['source']
  )
    throw new HttpCommandError('validation_failed', 'invoice booking evidence authority');
  if (
    body.organizationId !== provider['lexware_organization_id'] ||
    body.accountId !== plan['bank_account_id'] ||
    body.voucherId !== voucher['voucher_id'] ||
    body.transactionId !== transaction['transaction_id'] ||
    body.voucherId !== proof['voucher_id'] ||
    body.transactionId !== proof['transaction_id'] ||
    body.currency !== plan['assignment_currency'] ||
    body.currency !== proof['assigned_currency'] ||
    money(body.amount) !== money(plan['assignment_amount']) ||
    money(body.amount) !== money(proof['assigned_amount'])
  )
    throw new HttpCommandError('validation_failed', 'invoice booking readback mismatch');
}
