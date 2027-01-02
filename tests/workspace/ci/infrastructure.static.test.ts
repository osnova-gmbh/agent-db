import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { findSecretLiterals, isSecretFilename } from '../../../scripts/check-scope.mjs';

const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

it('keeps Bicep templates and parameter files out of the entire tracked tree', () => {
  expect(paths.filter((path) => /\.bicep(param)?$/i.test(path))).toEqual([]);
});

function checkDeploymentFile(path: string, text: string) {
  // Report only rule names. Never print matched credentials or personal directories in CI.
  const findings = findSecretLiterals(text).map(({ id }) => id);
  if (
    isSecretFilename(path.toLowerCase()) ||
    /(?:^|\/)\.env$|\.(?:key|tfstate(?:\.backup)?)$/i.test(path)
  ) {
    findings.push('private-file');
  }
  if (/(?:[a-z]:[\\/]+users[\\/]+|\/(?:home|users)\/)[^\s/\\$]+/i.test(text)) {
    findings.push('personal-directory');
  }
  if (/-----BEGIN [A-Z0-9 -]*PRIVATE KEY-----/.test(text)) findings.push('private-key-block');
  return findings;
}

it('checks tracked deployment, infrastructure and workflow files including templates', () => {
  const files = paths.filter((path) => /^(?:deploy|infra|\.github\/workflows)\//.test(path));
  expect(files).toContain('infra/compose/pq.yaml');
  for (const path of files) {
    expect(checkDeploymentFile(path, readFileSync(path, 'utf8')), path).toEqual([]);
  }
});

it('flags local state, private keys and machine paths without echoing their contents', () => {
  for (const path of ['infra/.env', 'deploy/server.KEY', 'deploy/example.tfstate.backup']) {
    expect(checkDeploymentFile(path, '')).toEqual(['private-file']);
  }
  for (const prefix of ['/home', '/Users', 'C:/Users', 'C:\\Users']) {
    const sep = prefix.includes('\\') ? '\\' : '/';
    for (const suffix of [['fixture'], ['fixture', 'file']]) {
      expect(checkDeploymentFile('deploy/example.tf', [prefix, ...suffix].join(sep))).toEqual([
        'personal-directory',
      ]);
    }
  }
  const header = ['-----BEGIN', 'ENCRYPTED', 'PRIVATE', 'KEY-----'].join(' ');
  expect(checkDeploymentFile('deploy/example.tftpl', header)).toEqual(['private-key-block']);
});
