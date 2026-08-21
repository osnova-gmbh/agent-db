import { readFileSync } from 'node:fs';
const t = readFileSync('packages/queue-boundary/node_modules/pg-boss/dist/contractor.js', 'utf8');
console.log(t.slice(10000, 11402));