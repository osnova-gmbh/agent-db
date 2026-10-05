import { queryOne, type SqlClient } from '../sql.js';
export function dispatchInvoiceDomainCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  const fn =
    name === 'invoice.documents.put'
      ? 'cmd_put_invoice_document'
      : name === 'invoice.booking.verify'
        ? 'cmd_verify_invoice_booking'
        : undefined;
  if (!fn) return undefined;
  const payload = { ...input };
  delete payload['idempotencyKey'];
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb,$2,$3) AS result`, [
    JSON.stringify(payload),
    key,
    hash,
  ]).then((row) => row?.result);
}
export function dispatchInvoiceDomainQuery(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  const fn =
    name === 'invoice.documents.get' || name === 'invoice.documents.lookup'
      ? 'get_invoice_document'
      : name === 'invoice.documents.worker_lookup'
        ? 'get_worker_invoice_document'
        : name === 'invoice.documents.history'
          ? 'get_invoice_document_history'
          : name === 'invoice.booking.material'
            ? 'get_invoice_booking_material'
            : undefined;
  if (!fn) return undefined;
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb) AS result`, [
    JSON.stringify(input),
  ]).then((row) => row?.result);
}
