#!/usr/bin/env node
import { generateCanonicalPythonClient } from './canonical-clientgen/python.mjs';

try {
  const result = await generateCanonicalPythonClient({
    quiet: process.argv.includes('--quiet'),
  });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
