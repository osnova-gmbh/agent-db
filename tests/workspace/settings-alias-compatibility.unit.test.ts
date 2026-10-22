import { describe, expect, it } from 'vitest';
import { compatibleLegacySchema } from '../../packages/deployment/src/modules/settings-schema.ts';

const original = {
  type: 'object',
  properties: {
    settings: {
      type: 'object',
      properties: {
        amount: { type: 'number', minimum: 1, maximum: 100 },
        name: { type: 'string', minLength: 1, maxLength: 40 },
        mode: { type: 'string', enum: ['read', 'write'] },
        labels: {
          type: 'array',
          minItems: 1,
          maxItems: 10,
          items: { type: 'string', minLength: 1, maxLength: 20 },
        },
      },
      required: ['amount', 'name'],
      additionalProperties: false,
    },
  },
  required: ['settings'],
  additionalProperties: false,
};

type SettingsSchema = typeof original.properties.settings;

function candidate(): typeof original {
  return structuredClone(original);
}

describe('legacy settings input alias compatibility', () => {
  it('accepts identical schemas and optional nested additions without mutating the published schema', () => {
    const before = structuredClone(original);
    expect(compatibleLegacySchema(original, before)).toBe(true);
    const next = candidate();
    Object.assign(next.properties.settings.properties, {
      allow_evidence_dominance: { type: 'boolean' },
    });
    expect(compatibleLegacySchema(original, next)).toBe(true);
    expect(original).toEqual(before);
  });

  it('rejects newly required names inherited from Object.prototype', () => {
    const next = candidate();
    Object.assign(next.properties.settings.properties, { toString: { type: 'boolean' } });
    next.properties.settings.required.push('toString');
    expect(compatibleLegacySchema(original, next)).toBe(false);
  });

  it.each([
    [
      'removed property',
      (s: SettingsSchema) => {
        Reflect.deleteProperty(s.properties, 'name');
      },
    ],
    [
      'removed required property',
      (s: SettingsSchema) => {
        s.required = ['amount'];
      },
    ],
    [
      'new required property',
      (s: SettingsSchema) => {
        Object.assign(s.properties, { added: { type: 'boolean' } });
        s.required.push('added');
      },
    ],
    [
      'changed type',
      (s: SettingsSchema) => {
        s.properties.amount.type = 'string';
      },
    ],
    [
      'lower minimum',
      (s: SettingsSchema) => {
        s.properties.amount.minimum = 0;
      },
    ],
    [
      'higher maximum',
      (s: SettingsSchema) => {
        s.properties.amount.maximum = 101;
      },
    ],
    [
      'removed bound',
      (s: SettingsSchema) => {
        Reflect.deleteProperty(s.properties.amount, 'maximum');
      },
    ],
    [
      'lower string minimum',
      (s: SettingsSchema) => {
        s.properties.name.minLength = 0;
      },
    ],
    [
      'higher string maximum',
      (s: SettingsSchema) => {
        s.properties.name.maxLength = 41;
      },
    ],
    [
      'lower list minimum',
      (s: SettingsSchema) => {
        s.properties.labels.minItems = 0;
      },
    ],
    [
      'higher list maximum',
      (s: SettingsSchema) => {
        s.properties.labels.maxItems = 11;
      },
    ],
    [
      'widened list item',
      (s: SettingsSchema) => {
        s.properties.labels.items.maxLength = 21;
      },
    ],
    [
      'widened enum',
      (s: SettingsSchema) => {
        s.properties.mode.enum.push('admin');
      },
    ],
    [
      'removed enum',
      (s: SettingsSchema) => {
        Reflect.deleteProperty(s.properties.mode, 'enum');
      },
    ],
    [
      'opened properties',
      (s: SettingsSchema) => {
        s.additionalProperties = true;
      },
    ],
  ])('rejects %s', (_name, change) => {
    const next = candidate();
    change(next.properties.settings);
    expect(compatibleLegacySchema(original, next)).toBe(false);
  });
});
