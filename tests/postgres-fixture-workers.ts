export function fixtureWorkers(value: string | undefined): number {
  const workers = value ?? '2';
  if (!/^[12]$/.test(workers)) throw new Error('AGENTDB_POSTGRES_WORKERS must be 1 or 2');
  return Number(workers);
}
