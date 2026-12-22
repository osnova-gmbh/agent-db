import {
  MODULE_KEY,
  MODULE_VERSION,
  MODULE_SHA256,
  type ModuleManifest,
  ModuleContractError,
} from '@agentdb/module-kit';
import { record } from './session.js';
/**
 * The exports an installation binds from its approved module requirement. The legacy
 * format-1 registry writers (bundle publication, policy bindings, export grants and their
 * tenant audit events) are deleted with the legacy module registry.
 */
export function dependencyExports(
  value: unknown,
  m: ModuleManifest,
  digest: string,
): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > 64)
    throw new ModuleContractError('requirements list required');
  const requirements = value.map((v) =>
    record(
      v,
      ['module_key', 'version', 'artifact_sha256', 'exports'],
      ['module_key', 'version', 'artifact_sha256', 'exports'],
    ),
  );
  if (new Set(requirements.map((r) => r['module_key'])).size !== requirements.length)
    throw new ModuleContractError('duplicate module requirement');
  for (const r of requirements) {
    if (
      typeof r['module_key'] !== 'string' ||
      !MODULE_KEY.test(r['module_key']) ||
      typeof r['version'] !== 'string' ||
      r['version'].length > 32 ||
      !MODULE_VERSION.test(r['version']) ||
      typeof r['artifact_sha256'] !== 'string' ||
      !MODULE_SHA256.test(r['artifact_sha256']) ||
      !Array.isArray(r['exports']) ||
      r['exports'].length > 128
    )
      throw new ModuleContractError('requirement identity');
    const refs = r['exports'].map((v) =>
      record(
        v,
        ['kind', 'key', 'export_version', 'contract_id'],
        ['kind', 'key', 'export_version', 'contract_id'],
      ),
    );
    if (
      new Set(refs.map((v) => v['key'])).size !== refs.length ||
      refs.some(
        (v) =>
          !['query', 'command'].includes(String(v['kind'])) ||
          typeof v['key'] !== 'string' ||
          !MODULE_KEY.test(v['key']) ||
          typeof v['contract_id'] !== 'string' ||
          !MODULE_KEY.test(v['contract_id']) ||
          typeof v['export_version'] !== 'string' ||
          v['export_version'].length > 32 ||
          !MODULE_VERSION.test(v['export_version']),
      )
    )
      throw new ModuleContractError('requirement export');
  }
  const matches = requirements.filter((r) => r['module_key'] === m.moduleKey);
  if (
    matches.length !== 1 ||
    matches[0]!['version'] !== m.version ||
    matches[0]!['artifact_sha256'] !== digest ||
    !Array.isArray(matches[0]!['exports'])
  )
    throw new ModuleContractError('installation module requirement');
  return (matches[0]!['exports'] as unknown[]).map((value) => {
    const r = record(
      value,
      ['kind', 'key', 'export_version', 'contract_id'],
      ['kind', 'key', 'export_version', 'contract_id'],
    );
    const e = m.exports.find(
      (e) =>
        e.key === r['key'] &&
        e.kind === r['kind'] &&
        e.version === r['export_version'] &&
        e.contractId === r['contract_id'] &&
        e.callerKinds.includes('fenced_worker'),
    );
    if (!e) throw new ModuleContractError('requirement export unavailable');
    return { kind: e.kind, key: e.key, exportVersion: e.version, contractId: e.contractId };
  });
}
