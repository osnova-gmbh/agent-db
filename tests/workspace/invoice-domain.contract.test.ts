import { describe, expect, it } from 'vitest';
import { parsePutAgentSpecializationRequest } from '../../packages/contracts/src/specialization.ts';
import {
  parsePutInvoiceDocumentRequest,
  parseVerifyInvoiceBookingRequest,
  parseInvoiceDocumentHistoryRequest,
} from '../../packages/contracts/src/invoice-domain.ts';
import { verifyInvoiceBookingEvidence } from '../../services/api/src/invoice-domain-booking.ts';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const specialization = {
  installationId: id,
  specializationKey: 'invoice.eu',
  moduleKey: 'cogit.invoice.v1',
  expectedVersion: 0,
  extensionFields: [{ name: 'cost_center', type: 'string', maxLength: 64 }],
};
const document = {
  generation: 1,
  processingId: id,
  specializationVersionId: id,
  expectedVersion: 0,
  resultArtifactId: id,
  resultSha256: 'a'.repeat(64),
  invoice: {
    supplier: 'Cloudflare',
    invoiceNumber: 'IN-1',
    invoiceDate: '2026-10-03',
    grossAmount: '160.00',
    currency: 'USD',
  },
  status: 'matched',
  extensions: {},
};
const booking = {
  generation: 1,
  expectedVersion: 1,
  actionId: id,
  evidenceArtifactId: id,
  provider: 'lexware',
  organizationId: 'org',
  accountId: 'account',
  transactionId: 'tx',
  voucherId: 'voucher',
  amount: '142.68',
  currency: 'EUR',
};
describe('bounded invoice domain contracts', () => {
  it('accepts meaningful typed fields and bounded extensions', () => {
    expect(parsePutAgentSpecializationRequest(specialization).extensionFields).toHaveLength(1);
    expect(parsePutInvoiceDocumentRequest(document).invoice.grossAmount).toBe('160.00');
  });
  it('bounds revision-keyset history requests and rejects unknown authority fields', () => {
    expect(parseInvoiceDocumentHistoryRequest({})).toEqual({ afterRevision: 0, limit: 100 });
    expect(parseInvoiceDocumentHistoryRequest({ afterRevision: 100, limit: 25 })).toEqual({
      afterRevision: 100,
      limit: 25,
    });
    for (const value of [
      { afterRevision: -1 },
      { afterRevision: '10' },
      { afterRevision: 1.1 },
      { afterRevision: 2147483648 },
      { afterRevision: null },
      { afterRevision: true },
      { limit: 0 },
      { limit: 101 },
      { limit: '2' },
      { tenantId: id },
      { invoiceId: id },
    ])
      expect(() => parseInvoiceDocumentHistoryRequest(value)).toThrow();
  });
  it('rejects unsafe schema identifiers, duplicate/unknown fields and malformed scalar types', () => {
    for (const key of ['tenant;DROP', 'invoice/other', 'A', 'a'.repeat(97)])
      expect(() =>
        parsePutAgentSpecializationRequest({ ...specialization, specializationKey: key }),
      ).toThrow();
    expect(() =>
      parsePutAgentSpecializationRequest({ ...specialization, schemaName: 'public' }),
    ).toThrow();
    expect(() =>
      parsePutAgentSpecializationRequest({
        ...specialization,
        extensionFields: [...specialization.extensionFields, ...specialization.extensionFields],
      }),
    ).toThrow();
    expect(() =>
      parsePutAgentSpecializationRequest({
        ...specialization,
        extensionFields: [{ name: 'custom', type: 'object' }],
      }),
    ).toThrow();
    for (const grossAmount of ['0', '-1', 'NaN', '1e3', '160.00001', '100000000000000'])
      expect(() =>
        parsePutInvoiceDocumentRequest({
          ...document,
          invoice: { ...document.invoice, grossAmount },
        }),
      ).toThrow();
    expect(() =>
      parsePutInvoiceDocumentRequest({
        ...document,
        invoice: { ...document.invoice, invoiceDate: '2026-02-30' },
      }),
    ).toThrow();
    expect(() =>
      parsePutInvoiceDocumentRequest({
        ...document,
        invoice: { ...document.invoice, currency: 'eur' },
      }),
    ).toThrow();
    expect(() => parsePutInvoiceDocumentRequest({ ...document, status: 'booked' })).toThrow();
    expect(() => parseVerifyInvoiceBookingRequest({ ...booking, receiptJson: '{}' })).toThrow();
  });
  it('accepts only proof bound to the exact action, manifest and typed booking', () => {
    const material = {
      tenantId: id,
      contentSha256: 'b'.repeat(64),
      actionId: id,
      inputSha256: 'c'.repeat(64),
    };
    const manifest = {
      schema: 'invoice.action.v1',
      plan: {
        operation: 'voucher_assignment',
        tenant_id: id,
        source: { content_hash: material.contentSha256 },
        provider: { lexware_organization_id: 'org' },
        bank_account_id: 'account',
        voucher: { voucher_id: 'voucher' },
        transaction: { transaction_id: 'tx' },
        assignment_amount: '142.6800',
        assignment_currency: 'EUR',
      },
    };
    const receipt = {
      schema: 'invoice.provider-result.v1',
      action_id: id,
      input_sha256: material.inputSha256,
      operation: 'voucher_assignment',
      result: {
        action_state: 'succeeded',
        dry_run: false,
        read_back: {
          voucher_id: 'voucher',
          transaction_id: 'tx',
          assigned_amount: '142.68',
          assigned_currency: 'EUR',
          source: 'verified-live-readback',
        },
      },
    };
    const parsed = parseVerifyInvoiceBookingRequest(booking);
    expect(() => verifyInvoiceBookingEvidence(parsed, material, manifest, receipt)).not.toThrow();
    for (const changes of [
      { transactionId: 'another' },
      { voucherId: 'another' },
      { accountId: 'another' },
      { amount: '142.69' },
      { currency: 'USD' },
    ])
      expect(() =>
        verifyInvoiceBookingEvidence({ ...parsed, ...changes }, material, manifest, receipt),
      ).toThrow();
    expect(() =>
      verifyInvoiceBookingEvidence(parsed, material, manifest, {
        ...receipt,
        result: { ...receipt.result, dry_run: true },
      }),
    ).toThrow();
    expect(() =>
      verifyInvoiceBookingEvidence(parsed, material, manifest, {
        ...receipt,
        input_sha256: 'd'.repeat(64),
      }),
    ).toThrow();
  });
});
