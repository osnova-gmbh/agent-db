import { existsSync, unlinkSync } from 'node:fs';
if (existsSync('tmp-commit.mjs')) {
  unlinkSync('tmp-commit.mjs');
  console.log('deleted');
} else {
  console.log('not found');
}
