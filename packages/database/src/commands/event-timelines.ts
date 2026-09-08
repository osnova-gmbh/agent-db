import { queryOne, type SqlClient } from '../sql.js';

export type TimelineScopeKind = 'tenant' | 'case' | 'task' | 'run' | 'execution' | 'object';

export interface TimelineQuery {
  limit?: number;
  after?: string;
  purpose?: string;
}

export async function getAuthorizedTimeline(
  client: SqlClient,
  scopeKind: TimelineScopeKind,
  scopeId: string | undefined,
  query?: TimelineQuery,
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_get_authorized_timeline: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_get_authorized_timeline($1, $2::uuid, $3, $4, $5)`,
    [
      scopeKind,
      scopeId ?? null,
      query?.limit ?? null,
      query?.after ?? null,
      query?.purpose ?? null,
    ],
  );
  return row?.cmd_get_authorized_timeline ?? {};
}
