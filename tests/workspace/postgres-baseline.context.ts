import { inject } from 'vitest';
import {
  createPilotDatabase,
  fixturePhase,
  type PilotDatabase,
  type PostgresBaseline,
} from './postgres-baseline.helpers.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    agentdbFixtureBaseline: PostgresBaseline;
    agentdbFixtureTimings: boolean;
  }
}

export async function pilotPhase<T>(phase: string, operation: () => Promise<T>): Promise<T> {
  return inject('agentdbFixtureTimings') ? fixturePhase(phase, operation) : operation();
}

export async function acquirePilotDatabase(): Promise<PilotDatabase | undefined> {
  const baseline = inject('agentdbFixtureBaseline');
  return baseline === undefined ? undefined : createPilotDatabase(baseline);
}
