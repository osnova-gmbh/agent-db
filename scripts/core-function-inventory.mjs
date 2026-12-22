import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function inventory() {
  const calls = new Set();
  const defined = new Set();
  for (const path of readdirSync('migrations/core')
    .filter((name) => name.endsWith('.sql'))
    .sort()) {
    const sql = readFileSync(join('migrations/core', path), 'utf8').replace(/--[^\n]*/g, '');
    for (const match of sql.matchAll(
      /\b(create(?:\s+or\s+replace)?|drop)\s+function\s+(?:if\s+exists\s+)?core\.(\w+)\s*\(/gi,
    )) {
      if (match[1].toLowerCase() === 'drop') defined.delete(match[2]);
      else defined.add(match[2]);
    }
  }
  for (const root of ['packages/database/src', 'services']) {
    for (const path of readdirSync(root, { recursive: true })) {
      if (!path.endsWith('.ts') || /(?:^|[/\\])(?:dist|node_modules)[/\\]/.test(path)) continue;
      // Comment lines (`//`, `/* ... */`, `/** ... */` and block continuation `*` lines)
      // name tables and functions in prose; only code counts as a call.
      const src = readFileSync(join(root, path), 'utf8')
        .replace(/^\s*(?:\/\/|\/\*|\*).*$/gm, '')
        .replace(/\binsert\s+into\s+core\.\w+/gi, '');
      for (const [, name] of src.matchAll(/\bcore\.(\w+)\s*\(/gi)) calls.add(name);
      // Dispatch tables and conditional selectors use literal SQL function names.
      if (src.includes('core.${')) {
        const names = [
          ...src.matchAll(
            /['"]((?:cmd_|get_|lookup_|put_module_|module_(?:resource_)?dispatch)\w*)['"]/g,
          ),
        ];
        if (!names.length) throw new Error('Unresolved core function selector in ' + path);
        for (const [, name] of names) calls.add(name);
      }
    }
  }
  return (
    [...calls]
      .sort()
      .map((name) => (defined.has(name) ? 'defined' : 'missing') + ' core.' + name)
      .join('\n') + '\n'
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.stdout.write(inventory());
