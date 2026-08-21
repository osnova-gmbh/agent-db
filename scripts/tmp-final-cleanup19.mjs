import { rmSync } from 'node:fs';

rmSync('scripts/tmp-final-cleanup18.mjs', { force: true });
console.log('removed tmp-final-cleanup18.mjs');