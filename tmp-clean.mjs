import { existsSync, unlinkSync } from 'node:fs';
for (const f of ['tmp-del.mjs', 'tmp-commit.mjs', 'tmp-ls.mjs']) {
  if (existsSync(f)) {
    unlinkSync(f);
    console.log('deleted', f);
  }
}
