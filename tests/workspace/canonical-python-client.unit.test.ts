import { describe, expect, it } from 'vitest';
import {
  CANONICAL_PYTHON_PATH,
  CANONICAL_PYTHON_PINS,
} from '../../scripts/canonical-clientgen/python.mjs';
import {
  annotateClosedPythonSchemas,
  normalizeNullablePythonAssignments,
} from '../../scripts/shadow-clientgen/python.mjs';
import { SHADOW_CLIENTGEN_PINS } from '../../scripts/shadow-clientgen/pins.mjs';

describe('canonical Python candidate generation', () => {
  it.each([
    {
      type: 'object',
      additionalProperties: { $ref: '#/components/schemas/CaseBoundedStateValue' },
    },
    { type: 'object' },
    { type: ['object', 'null'] },
  ])('preserves allowed map fields in schema %#', (schema) => {
    expect(annotateClosedPythonSchemas(schema)['x-agentdb-open-object']).toBe(true);
    expect(
      annotateClosedPythonSchemas({ type: 'object', additionalProperties: false }),
    ).not.toHaveProperty('x-agentdb-open-object');
  });
  it('keeps aliased nullable assignments outside the optional annotation', () => {
    expect(
      normalizeNullablePythonAssignments(
        '    value: Optional[Annotated[int, Field(ge=1)] = Field(alias="valueId")]',
      ),
    ).toBe('    value: Optional[Annotated[int, Field(ge=1)]] = Field(alias="valueId")');
  });
  it('retains nullable type arrays and actual boolean enum values in generated models', () => {
    expect(annotateClosedPythonSchemas({ type: ['string', 'null'], pattern: '^x$' })).toEqual({
      type: 'string',
      pattern: '^x$',
      nullable: true,
      'x-agentdb-nullable': true,
    });
    expect(annotateClosedPythonSchemas({ type: 'boolean', enum: [false] })).toEqual({
      type: 'boolean',
      enum: [false],
      'x-agentdb-boolean-enum': 'False',
    });
  });
  it('keeps the interim distribution tree and shadow defaults separate', () => {
    expect(CANONICAL_PYTHON_PATH.replaceAll('\\', '/')).toMatch(/clients\/python-canonical$/);
    expect(CANONICAL_PYTHON_PINS.pythonPackageVersion).toBe('0.2.26');
    expect(CANONICAL_PYTHON_PINS.pythonImportPackage).toBe('agentdb_client');
    expect(SHADOW_CLIENTGEN_PINS.pythonPackageVersion).toBe('0.2.0.dev0');
  });

  it('preserves closed oneOf branches without changing schema semantics or its input', () => {
    const source = {
      oneOf: [
        { type: 'object', additionalProperties: false, properties: { id: { type: 'string' } } },
      ],
      $defs: { open: { type: 'object', additionalProperties: true } },
    };
    const snapshot = structuredClone(source);
    const annotated = annotateClosedPythonSchemas(source);
    expect(source).toEqual(snapshot);
    expect(annotated.oneOf[0]).toEqual({
      ...source.oneOf[0],
      'x-agentdb-closed-object': true,
    });
    expect(annotated.$defs.open).toEqual({ ...source.$defs.open, 'x-agentdb-open-object': true });
  });
  it('does not treat authored property names as schema keywords', () => {
    const properties = {
      properties: { type: 'string' },
      additionalProperties: { type: 'string' },
      default: { type: 'object', additionalProperties: false },
    };
    const annotated = annotateClosedPythonSchemas({
      type: 'object',
      additionalProperties: false,
      properties,
    });
    expect(Object.keys(annotated.properties)).toEqual(Object.keys(properties));
    expect(annotated.properties.properties).toEqual(properties.properties);
    expect(annotated.properties.additionalProperties).toEqual(properties.additionalProperties);
    expect(annotated.properties.default['x-agentdb-closed-object']).toBe(true);
  });
  it('preserves literal defaults, consts, enums and examples unchanged', () => {
    const literal = { properties: 42, additionalProperties: { type: 'object' } };
    const source = {
      type: 'object',
      default: literal,
      const: literal,
      enum: [literal],
      examples: [literal],
    };
    const annotated = annotateClosedPythonSchemas(source);
    for (const key of ['default', 'const', 'enum', 'examples'])
      expect(annotated[key]).toEqual(source[key]);
  });
});
