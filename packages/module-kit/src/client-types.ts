import { assertValue } from './assertions.js';
import { ModuleContractError, type AssertionSchema } from './contracts.js';

/** Intersect enum members with the type/bounds, just as server validation does. */
function enumValues(schema: AssertionSchema): (string | number | boolean | null)[] {
  return (schema.enum ?? []).filter((value) => {
    try {
      assertValue(schema, value);
      return true;
    } catch (error) {
      if (error instanceof ModuleContractError) return false;
      throw error;
    }
  });
}

export function typescriptType(schema: AssertionSchema): string {
  if (schema.enum)
    return (
      enumValues(schema)
        .map((value) => JSON.stringify(value))
        .join(' | ') || 'never'
    );
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  return types
    .map((type) => {
      if (type === 'null') return 'null';
      if (type === 'string' || type === 'boolean') return type;
      if (type === 'integer' || type === 'number') return 'number';
      if (type === 'array') return `Array<${typescriptType(schema.items!)}>`;
      return `{${Object.entries(schema.properties ?? {})
        .map(
          ([key, child]) =>
            `${JSON.stringify(key)}${schema.required?.includes(key) ? '' : '?'}:${typescriptType(child)}`,
        )
        .join(';')}}`;
    })
    .join(' | ');
}

export interface PythonTypes {
  declarations: string[];
  imports: Set<string>;
}

function pythonEnum(schema: AssertionSchema, context: PythonTypes): string {
  const literals: string[] = [];
  let fractional = false;
  for (const value of enumValues(schema)) {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) fractional = true;
    else if (value === null) literals.push('None');
    else if (typeof value === 'boolean') literals.push(value ? 'True' : 'False');
    else literals.push(JSON.stringify(value));
  }
  const result: string[] = [];
  if (literals.length) {
    context.imports.add('Literal');
    result.push(`Literal[${literals.join(', ')}]`);
  }
  // Python Literal cannot represent floats. Their exact values remain a runtime
  // schema constraint; do not emit invalid Literal[1.5] annotations.
  if (fractional) result.push('float');
  if (result.length) return result.join(' | ');
  context.imports.add('Never');
  return 'Never';
}

export function pythonType(schema: AssertionSchema, name: string, context: PythonTypes): string {
  if (schema.enum) return pythonEnum(schema, context);
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  return types
    .map((type) => {
      if (type === 'null') return 'None';
      if (type === 'string') return 'str';
      if (type === 'boolean') return 'bool';
      if (type === 'integer') return 'int';
      if (type === 'number') return 'float';
      if (type === 'array') return `list[${pythonType(schema.items!, `${name}_Item`, context)}]`;
      context.imports.add('TypedDict');
      const fields = Object.entries(schema.properties ?? {}).map(([key, child]) => {
        let value = pythonType(child, `${name}_${Buffer.from(key).toString('hex')}`, context);
        if (!schema.required?.includes(key)) {
          context.imports.add('NotRequired');
          value = `NotRequired[${value}]`;
        }
        return `${JSON.stringify(key)}: ${value}`;
      });
      context.declarations.push(
        `${name} = TypedDict(${JSON.stringify(name)}, {${fields.join(', ')}})\n`,
      );
      return name;
    })
    .join(' | ');
}
