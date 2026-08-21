import { unlinkSync } from 'node:fs';
unlinkSync('scripts/rm-tmp.mjs');
console.log('removed');
