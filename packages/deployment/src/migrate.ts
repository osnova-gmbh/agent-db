export interface MigratorComposition {
  readonly command: 'migrate';
  readonly configured: false;
}
export function composeMigrator(): MigratorComposition {
  return { command: 'migrate', configured: false };
}
