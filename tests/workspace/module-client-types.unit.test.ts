import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  pythonType,
  typescriptType,
  type PythonTypes,
} from '../../packages/module-kit/src/client-types.js';
import {
  generateModuleContractBundle,
  manifestDigest,
  type ModuleManifest,
} from '../../packages/module-kit/src/index.js';

const state = { type: 'string', maxLength: 16, enum: ['draft', 'booked'] } as const;
function manifest(): ModuleManifest {
  const schema = {
    type: 'object' as const,
    properties: {
      state: { ...state, enum: [...state.enum] },
      reason: {
        type: ['string', 'null'] as ('string' | 'null')[],
        maxLength: 16,
        enum: ['review', null],
      },
    },
    required: ['state'],
    additionalProperties: false as const,
  };
  return {
    formatVersion: 1,
    moduleKey: 'example.records',
    version: '1.0.0',
    platform: { minSchema: 168, maxSchema: 999999 },
    upgradeFrom: [],
    retention: 'preserve',
    migrations: [],
    files: [],
    resources: [],
    policies: [],
    evidence: [],
    exports: [
      {
        key: 'records.get',
        kind: 'query',
        version: '1.0.0',
        contractId: 'records.get.v1',
        inputSchema: schema,
        outputSchema: schema,
        functionName: 'records_get',
        callerKinds: ['fenced_worker'],
        capability: 'records.read',
        policyScope: 'installation',
        requiredPolicies: [],
      },
    ],
  };
}

describe('generated package types', () => {
  it('checks real generated Python clients and rejects invalid enum consumers', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'module-python-types-'));
    try {
      const value = manifest();
      const generated = generateModuleContractBundle(value, manifestDigest(value));
      await writeFile(join(directory, 'client.py'), generated.python);
      const consumer = join(directory, 'consumer.py');
      const config = join(directory, 'pyrightconfig.json');
      await writeFile(
        config,
        JSON.stringify({
          include: ['client.py', 'consumer.py'],
          typeCheckingMode: 'strict',
          pythonVersion: '3.11',
        }),
      );
      const suffix = Buffer.from('records.get').toString('hex');
      const common = `from typing import Literal, assert_type
from client import ModuleTransport, records_get_${suffix}

async def run(transport: ModuleTransport) -> None:
    result = await records_get_${suffix}(transport, {"state": "draft", "reason": None})
    assert_type(result["state"], Literal["draft", "booked"])
`;
      const check = () => {
        const result = spawnSync(
          process.execPath,
          [
            createRequire(import.meta.url).resolve('pyright/index.js'),
            '--project',
            config,
            '--outputjson',
          ],
          { encoding: 'utf8', timeout: 20000 },
        );
        if (result.error) throw result.error;
        return result;
      };
      await writeFile(consumer, common);
      const positive = check();
      expect(positive.status, positive.stdout + positive.stderr).toBe(0);
      await writeFile(
        consumer,
        common + `    await records_get_${suffix}(transport, {"state": "typo"})\n`,
      );
      const negative = check();
      expect(negative.status, negative.stdout + negative.stderr).toBe(1);
      const output = JSON.parse(negative.stdout) as { generalDiagnostics: { rule: string }[] };
      expect(output.generalDiagnostics.map((item) => item.rule)).toEqual(['reportArgumentType']);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
  it('retains nullable enums in Python and exposes no Any transport escape', () => {
    const value = manifest();
    const generated = generateModuleContractBundle(value, manifestDigest(value));
    expect(generated.python).toContain('"state": Literal["draft", "booked"]');
    expect(generated.python).toContain('NotRequired[Literal["review", None]]');
    expect(generated.python).toContain('request: Mapping[str, object]) -> object');
    expect(generated.python).not.toMatch(/\bAny\b/);
  });

  it('emits only inhabitants admitted by the enum, type and bounds together', () => {
    const context: PythonTypes = { declarations: [], imports: new Set() };
    const schema = { type: 'integer' as const, minimum: 1, enum: [0, 2, 'wrong', null] };
    expect(typescriptType(schema)).toBe('2');
    expect(pythonType(schema, 'Value', context)).toBe('Literal[2]');
    expect(typescriptType({ type: 'boolean', enum: [true] })).toBe('true');
    expect(pythonType({ type: 'boolean', enum: [false] }, 'Value', context)).toBe('Literal[False]');
    expect(typescriptType({ type: 'string', maxLength: 2, enum: [false] })).toBe('never');
    expect(pythonType({ type: 'string', maxLength: 2, enum: [false] }, 'Value', context)).toBe(
      'Never',
    );
    expect(pythonType({ type: 'number', enum: [1.5] }, 'Value', context)).toBe('float');
    expect(pythonType({ type: 'number', enum: [1] }, 'Value', context)).toBe('float');
  });

  it('rejects invalid enum inputs and preserves literal result types with the real TS checker', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'module-types-'));
    try {
      const value = manifest();
      const generated = generateModuleContractBundle(value, manifestDigest(value));
      const client = join(directory, 'client.ts');
      const consumer = join(directory, 'consumer.ts');
      await writeFile(client, generated.typescript);
      const common = `import {invoke, type ModuleTransport} from './client';
declare const transport: ModuleTransport;
async function run() {
  const result = await invoke(transport, 'records.get', {state: 'draft', reason: null});
  const state: 'draft' | 'booked' = result.state;
  return state;
}
`;
      const diagnostics = (): readonly ts.Diagnostic[] =>
        ts.getPreEmitDiagnostics(
          ts.createProgram([client, consumer], {
            strict: true,
            noEmit: true,
            target: ts.ScriptTarget.ES2022,
            types: [],
          }),
        );
      await writeFile(consumer, common);
      expect(
        diagnostics().map((item) => ts.flattenDiagnosticMessageText(item.messageText, '\n')),
      ).toEqual([]);
      await writeFile(
        consumer,
        common +
          `
invoke(transport, 'records.get', {state: 'bogus'});
invoke(transport, 'records.get', {state: 'draft', reason: 'bogus'});
`,
      );
      const failures = diagnostics();
      expect(failures).toHaveLength(2);
      expect(failures.every((item) => item.code === 2322)).toBe(true);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
