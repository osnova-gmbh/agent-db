#!/usr/bin/env node
import { generateShadowClients } from './shadow-clientgen/index.mjs';

const args = new Set(process.argv.slice(2));
const targets = [];
if (args.has('--python-only')) targets.push('python');
if (args.has('--typescript-only')) targets.push('typescript');
if (targets.length === 0) targets.push('python', 'typescript');

try {
  const result = await generateShadowClients({
    targets,
    quiet: args.has('--quiet'),
  });
  console.log(
    JSON.stringify(
      {
        inputOpenApi: result.inputOpenApi,
        typescript: result.results.typescript?.outputDir,
        python: result.results.python?.outputDir,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
