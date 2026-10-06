import { describe, expect, it } from 'vitest';
import {
  assertValue,
  generateModuleContractBundle,
  manifestDigest,
  parseModuleManifest,
  type AssertionSchema,
  type ModuleManifest,
} from '../../packages/module-kit/src/index.js';
import { resourceManifest, resourceObject } from './resource-abi-fixture.helpers.ts';

const list = (manifest: ModuleManifest) =>
  manifest.exports.find((entry) => entry.key === 'records.list')!;
const get = (manifest: ModuleManifest) =>
  manifest.exports.find((entry) => entry.key === 'records.get')!;

describe('resource facade calling conventions', () => {
  it('accepts compatible UUID bounds and route-injected optional list inputs', () => {
    const manifest = resourceManifest();
    expect(parseModuleManifest(manifest)).toBe(manifest);
    expect(() => parseModuleManifest(resourceManifest('optional', true))).not.toThrow();
    get(manifest).inputSchema.properties!['objectId'] = { type: 'string', maxLength: 128 };
    list(manifest).inputSchema.required = ['limit'];
    expect(parseModuleManifest(manifest)).toBe(manifest);
  });

  const invalid: [string, (manifest: ModuleManifest) => void][] = [
    [
      'uninhabitable get input',
      (m) => {
        get(m).inputSchema.enum = [null];
      },
    ],
    [
      'uninhabitable list output',
      (m) => {
        list(m).outputSchema.enum = [null];
      },
    ],
    [
      'uninhabitable item output',
      (m) => {
        list(m).outputSchema.properties!['items']!.items!.enum = [null];
      },
    ],
    [
      'reserved catalog',
      (m) => {
        m.resources[0]!.key = 'catalog';
      },
    ],
    [
      'missing get identity',
      (m) => {
        get(m).inputSchema = resourceObject({});
      },
    ],
    [
      'optional get identity',
      (m) => {
        get(m).inputSchema.required = [];
      },
    ],
    [
      'numeric identity',
      (m) => {
        get(m).inputSchema.properties!['objectId'] = { type: 'integer' };
      },
    ],
    [
      'short identity',
      (m) => {
        get(m).inputSchema.properties!['objectId']!.maxLength = 35;
      },
    ],
    [
      'enumerated identity',
      (m) => {
        get(m).inputSchema.properties!['objectId']!.enum = ['11111111-1111-1111-1111-111111111111'];
      },
    ],
    [
      'extra required get input',
      (m) => {
        get(m).inputSchema.properties!['label'] = m.resources[0]!.fields['label']!;
        get(m).inputSchema.required!.push('label');
      },
    ],
    [
      'missing action identity',
      (m) => {
        m.exports[2]!.inputSchema = resourceObject({ state: m.resources[0]!.fields['state']! });
      },
    ],
    [
      'missing limit',
      (m) => {
        delete list(m).inputSchema.properties!['limit'];
      },
    ],
    [
      'incompatible page bound',
      (m) => {
        list(m).inputSchema.properties!['limit']!.maximum = 2;
      },
    ],
    [
      'missing cursor',
      (m) => {
        delete list(m).inputSchema.properties!['after'];
      },
    ],
    [
      'required cursor',
      (m) => {
        list(m).inputSchema.required = ['after'];
      },
    ],
    [
      'extra list input',
      (m) => {
        list(m).inputSchema.properties!['objectId'] = m.resources[0]!.fields['objectId']!;
      },
    ],
    [
      'select forwarded to export',
      (m) => {
        list(m).inputSchema.properties!['select'] = {
          type: 'array',
          maxItems: 3,
          items: { type: 'string', maxLength: 64 },
        };
      },
    ],
    [
      'missing filters',
      (m) => {
        delete list(m).inputSchema.properties!['filters'];
      },
    ],
    [
      'missing advertised filter',
      (m) => {
        list(m).inputSchema.properties!['filters']!.properties = {};
      },
    ],
    [
      'filter schema mismatch',
      (m) => {
        list(m).inputSchema.properties!['filters']!.properties!['state']!.properties!['eq'] = {
          type: 'string',
          maxLength: 3,
        };
      },
    ],
    [
      'missing sort',
      (m) => {
        delete list(m).inputSchema.properties!['sort'];
      },
    ],
    [
      'unsupported sort field',
      (m) => {
        list(m).inputSchema.properties!['sort']!.properties!['field']!.enum = ['state'];
      },
    ],
    [
      'missing direction',
      (m) => {
        list(m).inputSchema.properties!['sort']!.properties!['direction']!.enum = ['asc'];
      },
    ],
    [
      'missing items',
      (m) => {
        list(m).outputSchema = resourceObject({});
      },
    ],
    [
      'empty pages forbidden',
      (m) => {
        list(m).outputSchema.properties!['items']!.minItems = 1;
      },
    ],
    [
      'extra advertised sort field',
      (m) => {
        list(m).inputSchema.properties!['sort']!.properties!['field']!.enum!.push('state');
      },
    ],
    [
      'extra advertised direction',
      (m) => {
        list(m).inputSchema.properties!['sort']!.properties!['direction']!.enum!.push('sideways');
      },
    ],
    [
      'optional items',
      (m) => {
        list(m).outputSchema.required = [];
      },
    ],
    [
      'nonobject items',
      (m) => {
        list(m).outputSchema.properties!['items']!.items = { type: 'string', maxLength: 10 };
      },
    ],
    [
      'different projected fields',
      (m) => {
        m.resources[0]!.fields = { label: m.resources[0]!.fields['label']! };
      },
    ],
    [
      'duplicate filters',
      (m) => {
        m.resources[0]!.filters.push('state');
      },
    ],
  ];
  it.each(invalid)('rejects %s before generation or installation', (_name, mutate) => {
    const manifest = structuredClone(resourceManifest());
    mutate(manifest);
    expect(() => parseModuleManifest(manifest)).toThrow('validation_failed');
    expect(() => generateModuleContractBundle(manifest, manifestDigest(manifest))).toThrow(
      'validation_failed',
    );
  });

  it('describes projected resources separately from full export results', () => {
    const manifest = resourceManifest();
    const bundle = generateModuleContractBundle(manifest, manifestDigest(manifest));
    const spec = bundle.openapi as {
      paths: Record<
        string,
        {
          get: {
            responses: { '200': { content: { 'application/json': { schema: AssertionSchema } } } };
          };
        }
      >;
      components: { schemas: Record<string, AssertionSchema> };
    };
    const response =
      spec.paths['/v1/data/abi-records-fixture']!.get.responses['200'].content['application/json']
        .schema;
    expect(response.properties!['items']!.items!.required).toEqual([]);
    assertValue(response, {
      items: [{ label: 'only selected field' }],
      hasMore: false,
      nextAfter: null,
    });
    const original = Object.entries(spec.components.schemas).find(
      ([key]) => key.startsWith('records_list_') && key.endsWith('_Output'),
    )![1];
    expect(original.properties!['items']!.items!.required).toEqual(['objectId', 'label', 'state']);
    expect(() =>
      assertValue(original, { items: [{ label: 'partial' }], hasMore: false, nextAfter: null }),
    ).toThrow();
  });

  it.each(['list', 'get', 'create'])(
    'keeps a %s-named action separate from facade operations',
    (key) => {
      const manifest = resourceManifest();
      manifest.resources[0]!.actions = { [key]: 'records.finish' };
      expect(parseModuleManifest(manifest)).toBe(manifest);
      const bundle = generateModuleContractBundle(manifest, manifestDigest(manifest));
      const paths = (bundle.openapi as Record<string, unknown>)['paths'] as Record<
        string,
        Record<
          string,
          { operationId: string; parameters: { in: string }[]; responses: Record<string, unknown> }
        >
      >;
      const action = paths[`/v1/data/abi-records-fixture/{objectId}/actions/${key}`]!['post']!;
      expect(action.operationId).toBe(
        `resource_${Buffer.from('abi-records-fixture').toString('hex')}_action_${Buffer.from(key).toString('hex')}`,
      );
      expect(action.parameters.map((parameter) => parameter.in)).toEqual(['path', 'header']);
      expect(action.responses['201']).toBeUndefined();
      expect(action.responses['200']).toEqual({
        description: 'Registered result',
        content: {
          'application/json': {
            schema: {
              $ref: expect.stringMatching(/^#\/components\/schemas\/records_finish_.*_Output$/),
            },
          },
        },
      });
      const ids = Object.values(paths).flatMap((path) =>
        Object.values(path).map((operation) => operation.operationId),
      );
      expect(new Set(ids).size).toBe(ids.length);
    },
  );

  it.each([
    ['aa', 'bb_list', 'aa_action_bb', 'list'],
    ['aa', 'bb_get', 'aa_action_bb', 'get'],
    ['aa', 'bb_create', 'aa_action_bb', 'create'],
    ['aa', 'list', 'aa_action', 'list'],
    ['aa', 'bb_action_cc', 'aa_action_bb', 'cc'],
  ])(
    'separates legal resource/action identity tuples %s/%s and %s/%s',
    (firstKey, firstAction, secondKey, secondOperation) => {
      const manifest = resourceManifest();
      const resource = manifest.resources[0]!;
      manifest.resources = [
        { ...resource, key: firstKey!, actions: { [firstAction!]: 'records.finish' } },
        {
          ...resource,
          key: secondKey!,
          actions: ['list', 'get', 'create'].includes(secondOperation!)
            ? {}
            : { [secondOperation!]: 'records.finish' },
        },
      ];
      expect(parseModuleManifest(manifest)).toBe(manifest);
      const generated = generateModuleContractBundle(manifest, manifestDigest(manifest));
      const paths = (
        generated.openapi as { paths: Record<string, Record<string, { operationId: string }>> }
      ).paths;
      const ids = Object.values(paths).flatMap((path) =>
        Object.values(path).map((operation) => operation.operationId),
      );
      expect(new Set(ids).size).toBe(ids.length);
      expect(generateModuleContractBundle(manifest, manifestDigest(manifest)).openapi).toEqual(
        generated.openapi,
      );
    },
  );
});
