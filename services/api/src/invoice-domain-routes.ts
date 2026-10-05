import {
  parseLookupInvoiceDocumentRequest,
  parseInvoiceDocumentHistoryRequest,
  parsePutInvoiceDocumentRequest,
  parseWorkerInvoiceLookupRequest,
} from '@agentdb/contracts';
type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;
type Query = (name: string, input: Record<string, unknown>) => Result;
export function dispatchInvoiceDomainHttp(
  method: string,
  path: string,
  body: unknown,
  command: Command,
  query: Query,
): Result | undefined {
  if (method === 'POST') {
    if (path === '/v1/invoice-documents/lookup')
      return query('invoice.documents.lookup', parseLookupInvoiceDocumentRequest(body));
    const history = /^\/v1\/invoice-documents\/([0-9a-f-]{36})\/history$/.exec(path);
    if (history)
      return query('invoice.documents.history', {
        invoiceId: history[1],
        ...parseInvoiceDocumentHistoryRequest(body),
      });
    const put = /^\/v1\/worker\/attempts\/([0-9a-f-]{36})\/invoice-documents$/.exec(path);
    if (put)
      return command(
        'invoice.documents.put',
        { attemptId: put[1], ...parsePutInvoiceDocumentRequest(body) },
        200,
      );
    const lookup = /^\/v1\/worker\/attempts\/([0-9a-f-]{36})\/invoice-documents\/lookup$/.exec(
      path,
    );
    if (lookup)
      return query('invoice.documents.worker_lookup', {
        attemptId: lookup[1],
        ...parseWorkerInvoiceLookupRequest(body),
      });
  }
  const get = /^\/v1\/invoice-documents\/([0-9a-f-]{36})$/.exec(path);
  if (method === 'GET' && get) return query('invoice.documents.get', { invoiceId: get[1] });
  const history = /^\/v1\/invoice-documents\/([0-9a-f-]{36})\/history$/.exec(path);
  if (method === 'GET' && history)
    return query('invoice.documents.history', {
      invoiceId: history[1],
      afterRevision: 0,
      limit: 100,
    });
  return undefined;
}
