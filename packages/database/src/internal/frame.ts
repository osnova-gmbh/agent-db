import { createRequire } from 'node:module';
import pg, { type PoolClient, type QueryResult } from 'pg';

/**
 * One transaction frame: several extended-protocol statements written to the socket corked
 * and closed by a single Sync, so PostgreSQL answers them in one round trip. This is the
 * shape `signals.ts` uses for read transactions. It is not the driver's `pipeline` option,
 * which gives every statement its own Sync and routes `query_timeout` through socket
 * destruction.
 *
 * Failure semantics: PostgreSQL skips every message up to the Sync once one statement
 * fails, so a failed frame leaves the transaction aborted and later statements unexecuted.
 * The caller rolls back before the connection is reused (connection-recovery.ts). Values are
 * always bound parameters; no caller text is concatenated into a statement.
 */
export interface FrameStatement {
  readonly text: string;
  readonly values?: readonly unknown[];
  /** Keep the statement prepared under a per-connection name (bounded). Default false. */
  readonly prepare?: boolean;
  /** Request row metadata so the result carries typed rows. Default true. */
  readonly describe?: boolean;
}

/** Most named frame statements one connection prepares; the rest go unnamed. */
export const PREPARED_FRAME_STATEMENTS = 32;

interface WireConnection {
  stream: { cork?: () => void; uncork?: () => void };
  parse(query: { name?: string; text: string; types: number[] }): void;
  bind(config: {
    portal?: string;
    statement?: string;
    values?: unknown[];
    valueMapper?: unknown;
  }): void;
  describe(msg: { type: 'P' | 'S'; name?: string }): void;
  execute(config: { portal?: string; rows?: number }): void;
  sync(): void;
}

interface FrameState {
  readonly names: Map<string, string>;
  readonly parsed: Set<string>;
  /** After a failed frame the server-side parse state is unknown: send unnamed from then on. */
  poisoned: boolean;
}

const states = new WeakMap<object, FrameState>();
let sequence = 0;

const require = createRequire(import.meta.url);
const { prepareValue } = require('pg/lib/utils') as { prepareValue: (value: unknown) => unknown };

function wireOf(client: unknown): WireConnection | undefined {
  const connection = (client as { connection?: Partial<WireConnection> } | null)?.connection;
  return connection &&
    typeof connection.parse === 'function' &&
    typeof connection.bind === 'function' &&
    typeof connection.execute === 'function' &&
    typeof connection.sync === 'function'
    ? (connection as WireConnection)
    : undefined;
}

/** True when `client` is a node-postgres client whose wire connection a frame can write to. */
export function supportsFrames(client: unknown): client is PoolClient {
  return wireOf(client) !== undefined && typeof (client as PoolClient).query === 'function';
}

function stateOf(client: object): FrameState {
  let state = states.get(client);
  if (!state) {
    state = { names: new Map(), parsed: new Set(), poisoned: false };
    states.set(client, state);
  }
  return state;
}

function statementName(state: FrameState, text: string): string | undefined {
  if (state.poisoned) return undefined;
  const known = state.names.get(text);
  if (known !== undefined) return known;
  if (state.names.size >= PREPARED_FRAME_STATEMENTS) return undefined;
  const name = `agentdb_frame_${(++sequence).toString(36)}`;
  state.names.set(text, name);
  return name;
}

/**
 * Sends `statements` as one corked frame ended by one Sync and resolves with one result per
 * statement, in order. Rejects with the first statement's PostgreSQL error.
 */
export function executeFrame(
  client: PoolClient,
  statements: readonly FrameStatement[],
): Promise<QueryResult[]> {
  const connection = wireOf(client);
  if (!connection) return Promise.reject(new Error('Frame needs a node-postgres client'));
  if (statements.length === 0) return Promise.resolve([]);
  const state = stateOf(client);
  return new Promise((resolve, reject) => {
    const used: string[] = [];
    const query = new pg.Query({ text: statements[0]!.text }, (error, results) => {
      if (error) {
        state.poisoned = true;
        return reject(error);
      }
      const list = (Array.isArray(results) ? results : [results]) as QueryResult[];
      if (list.length !== statements.length) {
        state.poisoned = true;
        return reject(new Error('Transaction frame returned an unexpected result count'));
      }
      for (const name of used) state.parsed.add(name);
      resolve(list);
    });
    query.submit = (wire) => {
      const conn = wire as unknown as WireConnection;
      try {
        conn.stream.cork?.();
        for (const statement of statements) {
          const name = statement.prepare ? statementName(state, statement.text) : undefined;
          if (name !== undefined) {
            if (!state.parsed.has(name) && !used.includes(name)) {
              conn.parse({ name, text: statement.text, types: [] });
            }
            used.push(name);
          } else {
            conn.parse({ name: '', text: statement.text, types: [] });
          }
          conn.bind({
            portal: '',
            statement: name ?? '',
            values: [...(statement.values ?? [])],
            valueMapper: prepareValue,
          });
          if (statement.describe !== false) conn.describe({ type: 'P', name: '' });
          conn.execute({ portal: '' });
        }
        conn.sync();
      } finally {
        conn.stream.uncork?.();
      }
      return null;
    };
    client.query(query);
  });
}

type QueryClient = Pick<PoolClient, 'query'>;

/**
 * `executeFrame` on a node-postgres client; any other client (a test double, a wrapper
 * without a wire connection) gets the same statements one after another. Never issues a
 * second `client.query` while one is still running, which pg@9 will refuse.
 */
export async function runFrame(
  client: QueryClient,
  statements: readonly FrameStatement[],
): Promise<Array<{ rows: Record<string, unknown>[] }>> {
  if (supportsFrames(client)) return executeFrame(client, statements);
  const results: Array<{ rows: Record<string, unknown>[] }> = [];
  for (const statement of statements) {
    const result = await (client as PoolClient).query(
      statement.text,
      statement.values ? [...statement.values] : undefined,
    );
    results.push(result);
  }
  return results;
}
