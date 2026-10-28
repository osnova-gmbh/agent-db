import { describe, expect, it } from 'vitest';
import { parseGrantCapabilityRequest } from '../../packages/contracts/src/capability-grants.ts';

const id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const grant = (capability: string, scope: unknown) => ({ principalId: id, capability, scope });
describe('closed effect capability issuance contracts', () => {
  it.each(['object.read', 'object.events.read'])(
    'accepts bounded object scope for %s',
    (capability) => {
      const value = grant(capability, {
        objectId: id,
        purpose: 'audit:review',
        maxClassification: 'confidential',
        validFrom: '2026-10-28T11:00:00+02:00',
        validUntil: '2026-10-29T00:00:00Z',
      });
      expect(parseGrantCapabilityRequest(value).scope).toEqual({
        ...(value.scope as object),
        validFrom: '2026-10-28T09:00:00.000Z',
        validUntil: '2026-10-29T00:00:00.000Z',
      });
    },
  );
  it.each(['agent.settings.read', 'agent.settings.write'])(
    'accepts exact settings effect for %s',
    (capability) => {
      const value = grant(capability, { installationId: id });
      expect(parseGrantCapabilityRequest(value)).toEqual(value);
    },
  );
  it.each([
    grant('action.execute', { objectId: id }),
    grant('action.execute', { installationId: id }),
    grant('object.read', { installationId: id }),
    grant('agent.settings.read', { objectId: id }),
    grant('object.read', { objectId: id, moduleKey: 'module.test' }),
    grant('object.read', { objectId: id, installationId: id }),
    grant('object.read', { objectId: id, unknown: true }),
    grant('agent.settings.read', { installationId: id, validUntil: '2026-10-29T00:00:00Z' }),
    grant('object.read', { objectId: id, purpose: '' }),
    grant('object.read', { objectId: id, maxClassification: 'root' }),
    grant('object.read', { objectId: id, maxClassification: ['public'] }),
    grant('object.read', { objectId: id, validFrom: '2026-10-28T24:00:00Z' }),
    grant('object.read', { objectId: id, validFrom: '2026-10-28T00:00:00+01:99' }),
    grant('object.read', { objectId: id, validFrom: '0001-01-01T00:00:00+23:00' }),
    grant('object.read', { objectId: id, validFrom: '9999-12-31T23:59:59-23:00' }),
    grant('object.read', { objectId: id, validFrom: '2026-02-30T00:00:00Z' }),
    grant('object.read', { objectId: id, validFrom: '2026-10-28T25:00:00Z' }),
    grant('object.read', { objectId: id, validFrom: '2026-10-28' }),
    grant('object.read', {
      objectId: id,
      validFrom: '2026-10-28T00:00:00Z',
      validUntil: '2026-10-28T00:00:00Z',
    }),
    grant('object.read', { objectId: id, validUntil: null }),
  ])('rejects unrelated capabilities and mixed, unknown or invalid scope fields', (value) => {
    expect(() => parseGrantCapabilityRequest(value)).toThrow('validation_failed');
  });
});
