// How a setting reads back after ALTER SYSTEM: PostgreSQL reports some values in another
// spelling than the one set. `wal_compression = on` reads back as `pglz` (PostgreSQL 15+),
// and booleans may read back as on/off whatever spelling was set.

const BOOLEAN = new Map([
  ['on', 'on'],
  ['true', 'on'],
  ['yes', 'on'],
  ['1', 'on'],
  ['off', 'off'],
  ['false', 'off'],
  ['no', 'off'],
  ['0', 'off'],
]);

function canonical(name, value) {
  const v = String(value).trim().toLowerCase();
  if (name.toLowerCase() === 'wal_compression') {
    // `on` selects pglz; `off` and the method names stand for themselves.
    if (BOOLEAN.get(v) === 'on') return 'pglz';
    if (BOOLEAN.get(v) === 'off') return 'off';
    return v;
  }
  return BOOLEAN.get(v) ?? v;
}

/** True when the value PostgreSQL shows is the value that was set. */
export function settingTook(name, wanted, shown) {
  return canonical(name, wanted) === canonical(name, shown);
}
