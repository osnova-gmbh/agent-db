import { bootCoordinatorShell } from './main.js';

void bootCoordinatorShell({ hold: true }).catch(() => {
  process.stderr.write('coordinator startup failed\n');
  process.exitCode = 1;
});
