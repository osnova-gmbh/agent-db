import { pythonType, type PythonTypes } from './client-types.js';
import type { ModuleManifest } from './contracts.js';

export function pythonClient(manifest: ModuleManifest, digest: string): string {
  const context: PythonTypes = { declarations: [], imports: new Set(['Protocol']) };
  const methods = manifest.exports
    .filter((entry) => !entry.internal && ['command', 'query'].includes(entry.kind))
    .map((entry) => {
      context.imports.add('cast');
      const suffix = Buffer.from(entry.key).toString('hex');
      const input = pythonType(entry.inputSchema, `Input_${suffix}`, context);
      const output = pythonType(entry.outputSchema, `Output_${suffix}`, context);
      return `async def ${entry.key.replace(/[.-]/g, '_')}_${suffix}(transport: ModuleTransport, payload: ${input}) -> ${output}:\n    return cast(${output}, await transport.invoke({"moduleKey": MODULE_KEY, "moduleVersion": MODULE_VERSION, "artifactSha256": ARTIFACT_SHA256, "exportKey": ${JSON.stringify(entry.key)}, "kind": ${JSON.stringify(entry.kind)}, "exportVersion": ${JSON.stringify(entry.version)}, "contractId": ${JSON.stringify(entry.contractId)}, "input": payload}))\n`;
    });
  return `# Generated immutable package contract.\n# Domain constraints beyond Python's type system remain enforced by the export schema.\nfrom collections.abc import Mapping\nfrom typing import ${[...context.imports].sort().join(', ')}\nMODULE_KEY=${JSON.stringify(manifest.moduleKey)}\nMODULE_VERSION=${JSON.stringify(manifest.version)}\nARTIFACT_SHA256=${JSON.stringify(digest)}\nclass ModuleTransport(Protocol):\n    async def invoke(self, request: Mapping[str, object]) -> object: ...\n\n${context.declarations.join('\n')}\n${methods.join('\n')}`;
}
