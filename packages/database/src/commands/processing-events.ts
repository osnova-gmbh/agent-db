import { CommandError, type SqlClient } from '../sql.js';
import { appendExecutionEvent } from './runtime-audit.js';

export function dispatchProcessingEventsCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
): Promise<unknown> | undefined {
  if (name !== 'processing.events.record') return undefined;
  const { generation, stageKey, stageOrder, status, reasonCode, details, evidence } = input;
  if (
    typeof stageKey !== 'string' ||
    typeof stageOrder !== 'number' ||
    typeof status !== 'string' ||
    !Array.isArray(evidence)
  )
    throw new CommandError('validation_failed');
  const receipt = { stageKey, stageOrder, status };
  return appendExecutionEvent(
    client,
    input,
    key,
    'processing.stage',
    `${stageOrder}:${stageKey}:${status}`,
    { ...receipt, generation, reasonCode, details, evidence },
    receipt,
    evidence,
  );
}
