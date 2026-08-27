import { bootApiShell } from './main.js';

void bootApiShell({ hold: true }).catch(() => {
  process.stderr.write('api startup failed\n');
  process.exitCode = 1;
});
