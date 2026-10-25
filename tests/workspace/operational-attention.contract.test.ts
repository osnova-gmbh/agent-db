import { describe, expect, it } from 'vitest';
import {
  parseObserveOperationalAttentionRequest,
  parseQueryOperationalAttentionRequest,
} from '../../packages/contracts/src/index.ts';
const route = {
  namespace: 'invoice-test',
  installationId: '11111111-1111-4111-8111-111111111111',
  sourceId: '22222222-2222-4222-8222-222222222222',
  configurationSha256: 'a'.repeat(64),
  scanGeneration: 1,
};
describe('operational attention contract', () => {
  it('accepts bounded scoped observation without caller incident content', () => {
    expect(parseObserveOperationalAttentionRequest(route)).toEqual(route);
    expect(
      parseObserveOperationalAttentionRequest({ ...route, sourceSchemaVersion: 2 })[
        'sourceSchemaVersion'
      ],
    ).toBe(2);
    for (const change of [
      { tenantId: route.sourceId },
      { reasonCode: 'forged' },
      { scanGeneration: 0 },
      { sourceSchemaVersion: 3 },
      { sourceSchemaVersion: '2' },
      { sourceSchemaVersion: true },
      { bookingEventId: route.sourceId },
      { sourceSchemaVersion: 2, bookingEventId: 'fake' },
      { scanStaleSeconds: 0 },
      { processingStaleSeconds: 604801 },
      { namespace: 'bad namespace' },
      { sourceId: 'invalid' },
    ])
      expect(() => parseObserveOperationalAttentionRequest({ ...route, ...change })).toThrow();
  });
  it('requires string positions and rejects unbounded pages', () => {
    expect(
      parseQueryOperationalAttentionRequest({ ...route, after: '0', through: '100', limit: 100 })[
        'limit'
      ],
    ).toBe(100);
    for (const change of [
      { after: 1 },
      { through: '-1' },
      { limit: 101 },
      { limit: 0 },
      { source: 'arbitrary' },
      { credentialAccount: 'other/account' },
    ])
      expect(() => parseQueryOperationalAttentionRequest({ ...route, ...change })).toThrow();
  });
});
