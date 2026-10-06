import type { TestProject } from 'vitest/node';
import { startPostgresBaseline, stopPostgresBaseline } from './postgres-baseline.bootstrap.ts';

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const baseline = await startPostgresBaseline();
  try {
    project.provide('agentdbFixtureBaseline', baseline);
  } catch (error) {
    await stopPostgresBaseline(baseline);
    throw error;
  }
  return async () => stopPostgresBaseline(baseline);
}
