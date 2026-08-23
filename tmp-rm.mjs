import fs from 'node:fs';
fs.unlinkSync('tmp-cleanup.mjs');
console.log('removed');