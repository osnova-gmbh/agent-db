import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { inventory } from '../../scripts/core-function-inventory.mjs';

it('detects missing core functions, including regressions in the pre-baseline backlog', () => {
  expect(inventory()).toBe(readFileSync('docs/db/core-function-inventory.txt', 'utf8'));
});
