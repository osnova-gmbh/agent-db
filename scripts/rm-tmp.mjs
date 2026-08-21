import { unlinkSync } from 'node:fs';
unlinkSync('scripts/_rm-x.mjs');
console.log('removed');
