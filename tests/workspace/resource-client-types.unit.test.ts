import { spawnSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  generateModuleContractBundle,
  manifestDigest,
} from '../../packages/module-kit/src/index.js';
import { resourceManifest } from './resource-abi-fixture.helpers.ts';

describe('independent resource generated consumers', () => {
  it('checks TypeScript identities, injected inputs and literal action results', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'resource-ts-consumer-'));
    try {
      const manifest = resourceManifest();
      const bundle = generateModuleContractBundle(manifest, manifestDigest(manifest));
      const client = join(directory, 'client.ts');
      const consumer = join(directory, 'consumer.ts');
      await writeFile(client, bundle.typescript);
      const positive = `import {invoke, type ModuleTransport} from './client';
declare const transport: ModuleTransport;
async function run() {
  const created = await invoke(transport, 'records.create', {label: 'first'});
  const objectId: string = created.objectId;
  const got = await invoke(transport, 'records.get', {objectId});
  const finished = await invoke(transport, 'records.finish', {objectId, state: 'done'});
  const state: 'draft' | 'done' = finished.state;
  const listed = await invoke(transport, 'records.list', {limit: 3, after: 'first', filters: {state: {eq: 'draft'}}, sort: {field: 'label', direction: 'asc'}});
  return [got.label, listed.items[0]?.label, state];
}`;
      const diagnostics = (): readonly ts.Diagnostic[] =>
        ts.getPreEmitDiagnostics(
          ts.createProgram([client, consumer], {
            strict: true,
            noEmit: true,
            target: ts.ScriptTarget.ES2022,
            types: [],
          }),
        );
      await writeFile(consumer, positive);
      expect(
        diagnostics().map((entry) => ts.flattenDiagnosticMessageText(entry.messageText, '\n')),
      ).toEqual([]);
      await writeFile(
        consumer,
        `${positive}
invoke(transport, 'records.get', {});
invoke(transport, 'records.finish', {objectId: 'id', state: 'typo'});
invoke(transport, 'records.list', {sort: {field: 'state', direction: 'asc'}});
`,
      );
      expect(diagnostics()).toHaveLength(3);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('checks generated Python callers and rejects missing identities and invalid actions', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'resource-python-consumer-'));
    try {
      const manifest = resourceManifest();
      const bundle = generateModuleContractBundle(manifest, manifestDigest(manifest));
      await writeFile(join(directory, 'client.py'), bundle.python);
      const config = join(directory, 'pyrightconfig.json');
      await writeFile(
        config,
        JSON.stringify({
          include: ['client.py', 'consumer.py'],
          typeCheckingMode: 'strict',
          pythonVersion: '3.11',
        }),
      );
      const method = (key: string) =>
        key.replaceAll('.', '_') + '_' + Buffer.from(key).toString('hex');
      const get = method('records.get');
      const finish = method('records.finish');
      const positive = `from typing import Literal, assert_type
from client import ModuleTransport, ${get}, ${finish}

async def run(transport: ModuleTransport) -> None:
    result = await ${get}(transport, {"objectId": "11111111-1111-1111-1111-111111111111"})
    assert_type(result["state"], Literal["draft", "done"])
    await ${finish}(transport, {"objectId": result["objectId"], "state": "done"})
`;
      const consumer = join(directory, 'consumer.py');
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
      await writeFile(consumer, positive);
      const accepted = check();
      expect(accepted.status, accepted.stdout + accepted.stderr).toBe(0);
      await writeFile(
        consumer,
        `${positive}    await ${get}(transport, {})\n    await ${finish}(transport, {"objectId": "id", "state": "typo"})\n`,
      );
      const rejected = check();
      expect(rejected.status, rejected.stdout + rejected.stderr).toBe(1);
      const output = JSON.parse(rejected.stdout) as { generalDiagnostics: { rule: string }[] };
      expect(output.generalDiagnostics.map((entry) => entry.rule)).toEqual([
        'reportArgumentType',
        'reportArgumentType',
      ]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
