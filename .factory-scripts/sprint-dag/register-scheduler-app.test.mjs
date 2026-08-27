import assert from 'node:assert/strict';
import test from 'node:test';
import { assertDistinctScheduler } from './register-scheduler-app.mjs';

test('refuses to wire the Factory App as the Scheduler App', () => {
  assert.throws(
    () => assertDistinctScheduler({ id: 4717009, slug: 'factory-workflows' }),
    /must not reuse/,
  );
  assert.throws(
    () => assertDistinctScheduler({ id: 1, slug: 'factory-workflows' }),
    /must not reuse/,
  );
  assert.doesNotThrow(() => assertDistinctScheduler({ id: 99, slug: 'agent-db-scheduler' }));
});
