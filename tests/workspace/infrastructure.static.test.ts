import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('keeps Bicep templates and parameter files out of the entire tracked tree', () => {
  const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0');
  expect(paths.filter((path) => /\.bicep(param)?$/i.test(path))).toEqual([]);
});
