#!/usr/bin/env node
import { dispatch, USAGE } from './cli.js';

void dispatch(process.argv.slice(2)).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'agentdb command failed';
  process.stderr.write(`${message === USAGE.trim() ? USAGE.trim() : message}\n`);
  process.exitCode = 1;
});
