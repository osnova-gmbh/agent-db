import { assertExactKeys } from '../../../../packages/contracts/src/event-parse-primitives.ts';
import {
  asRecord,
  requireInteger,
  requireNonNegativeInteger,
  SHA256,
} from '../../../../packages/contracts/src/parse.ts';
import { domainText, domainUuid } from '../../../../packages/contracts/src/specialization.ts';

const MONEY = /^(?:0|[1-9][0-9]{0,13})(?:\.[0-9]{1,4})?$/;
const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export function domainMoney(
  record: Record<string, unknown>,
  key: string,
  positive = false,
): string {
  const value = domainText(record, key, 32);
  if (!MONEY.test(value) || (positive && !/[1-9]/.test(value)))
    throw new Error('validation_failed');
  return value;
}
function date(record: Record<string, unknown>, key: string): string {
  const value = domainText(record, key, 10);
  if (
    !DATE.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw new Error('validation_failed');
  return value;
}
function hash(record: Record<string, unknown>, key: string): string {
  const value = domainText(record, key, 64);
  if (!SHA256.test(value)) throw new Error('validation_failed');
  return value;
}
export function parseInvoiceDomainFields(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, [
    'supplier',
    'invoiceNumber',
    'invoiceDate',
    'grossAmount',
    'currency',
    'dueDate',
    'netAmount',
    'taxAmount',
    'vatId',
    'iban',
    'purchaseOrderReference',
  ]);
  const currency = domainText(record, 'currency', 3);
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('validation_failed');
  return {
    supplier: domainText(record, 'supplier', 256),
    invoiceNumber: domainText(record, 'invoiceNumber', 128),
    invoiceDate: date(record, 'invoiceDate'),
    grossAmount: domainMoney(record, 'grossAmount', true),
    currency,
    ...Object.fromEntries(
      ['dueDate', 'netAmount', 'taxAmount', 'vatId', 'iban', 'purchaseOrderReference']
        .filter((key) => record[key] !== undefined)
        .map((key) => [
          key,
          key === 'dueDate'
            ? date(record, key)
            : ['netAmount', 'taxAmount'].includes(key)
              ? domainMoney(record, key)
              : domainText(record, key, key === 'purchaseOrderReference' ? 128 : 64),
        ]),
    ),
  };
}
export function parsePutInvoiceDocumentRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, [
    'generation',
    'processingId',
    'specializationVersionId',
    'expectedVersion',
    'resultArtifactId',
    'resultSha256',
    'invoice',
    'status',
    'extensions',
  ]);
  const status = domainText(record, 'status', 32);
  const extensions = asRecord(record['extensions']);
  if (
    !['interpreted', 'matched', 'review_required'].includes(status) ||
    Object.keys(extensions).length > 32 ||
    JSON.stringify(extensions).length > 16384
  )
    throw new Error('validation_failed');
  return {
    generation: requireInteger(record, 'generation'),
    processingId: domainUuid(record, 'processingId'),
    specializationVersionId: domainUuid(record, 'specializationVersionId'),
    expectedVersion: requireNonNegativeInteger(record, 'expectedVersion'),
    resultArtifactId: domainUuid(record, 'resultArtifactId'),
    resultSha256: hash(record, 'resultSha256'),
    invoice: parseInvoiceDomainFields(record['invoice']),
    status,
    extensions,
  };
}
export function parseVerifyInvoiceBookingRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, [
    'generation',
    'expectedVersion',
    'actionId',
    'evidenceArtifactId',
    'provider',
    'organizationId',
    'accountId',
    'transactionId',
    'voucherId',
    'amount',
    'currency',
  ]);
  const provider = domainText(record, 'provider', 32);
  const currency = domainText(record, 'currency', 3);
  if (provider !== 'lexware' || !/^[A-Z]{3}$/.test(currency)) throw new Error('validation_failed');
  return {
    generation: requireInteger(record, 'generation'),
    expectedVersion: requireInteger(record, 'expectedVersion'),
    actionId: domainUuid(record, 'actionId'),
    evidenceArtifactId: domainUuid(record, 'evidenceArtifactId'),
    provider,
    organizationId: domainText(record, 'organizationId', 128),
    accountId: domainText(record, 'accountId', 128),
    transactionId: domainText(record, 'transactionId', 128),
    voucherId: domainText(record, 'voucherId', 128),
    amount: domainMoney(record, 'amount', true),
    currency,
  };
}
export function parseLookupInvoiceDocumentRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, ['installationId', 'contentSha256']);
  return {
    installationId: domainUuid(record, 'installationId'),
    contentSha256: hash(record, 'contentSha256'),
  };
}
export function parseWorkerInvoiceLookupRequest(value: unknown) {
  const record = asRecord(value);
  assertExactKeys(record, ['generation', 'processingId']);
  return {
    generation: requireInteger(record, 'generation'),
    processingId: domainUuid(record, 'processingId'),
  };
}
export function parseInvoiceDocumentHistoryRequest(value: unknown): {
  afterRevision: number;
  limit: number;
} {
  const record = asRecord(value);
  assertExactKeys(record, ['afterRevision', 'limit']);
  const afterRevision =
    record['afterRevision'] === undefined ? 0 : requireNonNegativeInteger(record, 'afterRevision');
  const limit = record['limit'] === undefined ? 100 : requireInteger(record, 'limit');
  if (afterRevision > 2147483647 || limit > 100) throw new Error('validation_failed');
  return { afterRevision, limit };
}
