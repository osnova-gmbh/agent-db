import type { ClockPort, IdPort } from '@agentdb/application';
export function fixedClock(now: string): ClockPort {
  return { now: () => now };
}
export function sequenceIds(ids: readonly string[]): IdPort {
  let index = 0;
  return {
    create: () => {
      const id = ids[index++];
      if (id === undefined) throw new Error('ID sequence exhausted');
      return id;
    },
  };
}
