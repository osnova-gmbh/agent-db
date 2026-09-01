#!/usr/bin/env node
import { runAgentDb } from './index.js';

process.exitCode = await runAgentDb(process.argv.slice(2));
