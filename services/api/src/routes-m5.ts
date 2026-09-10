import {
  parseAcceptCaseIntakeRequest,
  parseAdmitCaseIntakeTriageRequest,
  parseCreateCaseStartTemplateRequest,
  parseQuarantineCaseIntakeRequest,
  parseRecordResolutionCandidateRequest,
  parseRejectCaseIntakeRequest,
  parseResolveCaseIntakeRequest,
} from '@agentdb/contracts';

const UUID = '[0-9a-f-]{36}';

type CommandFn = (
  name: string,
  input: object,
  status: number,
) => Promise<{ status: number; body: unknown }>;
type QueryFn = (
  name: string,
  input: Record<string, unknown>,
) => Promise<{ status: number; body: unknown }>;

function listQueryInput(listQuery?: {
  limit?: number;
  after?: string;
  edgeLimit?: number;
  edgeAfter?: string;
  purpose?: string;
}): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  if (listQuery?.limit !== undefined) input['limit'] = listQuery.limit;
  if (listQuery?.after !== undefined) input['after'] = listQuery.after;
  if (listQuery?.edgeLimit !== undefined) input['edgeLimit'] = listQuery.edgeLimit;
  if (listQuery?.edgeAfter !== undefined) input['edgeAfter'] = listQuery.edgeAfter;
  if (listQuery?.purpose !== undefined) input['purpose'] = listQuery.purpose;
  return input;
}

export async function dispatchM5Http(
  method: string,
  path: string,
  body: unknown,
  command: CommandFn,
  query: QueryFn,
  listQuery?: {
    limit?: number;
    after?: string;
    edgeLimit?: number;
    edgeAfter?: string;
    purpose?: string;
  },
): Promise<{ status: number; body: unknown } | undefined> {
  if (method === 'POST' && path === '/v1/case-intakes') {
    return command('intakes.accept', parseAcceptCaseIntakeRequest(body), 201);
  }
  if (method === 'POST' && path === '/v1/case-start-templates') {
    return command('case_start_templates.create', parseCreateCaseStartTemplateRequest(body), 201);
  }
  const transition = new RegExp(`^/v1/case-intakes/(${UUID})/(reject|quarantine)$`).exec(path);
  if (method === 'POST' && transition) {
    if (transition[2] === 'reject') {
      return command(
        'intakes.reject',
        { intakeId: transition[1], ...parseRejectCaseIntakeRequest(body) },
        200,
      );
    }
    return command(
      'intakes.quarantine',
      { intakeId: transition[1], ...parseQuarantineCaseIntakeRequest(body) },
      200,
    );
  }
  const triage = new RegExp(`^/v1/case-intakes/(${UUID})/triage$`).exec(path);
  if (method === 'POST' && triage) {
    return command(
      'intakes.admit_triage',
      { intakeId: triage[1], ...parseAdmitCaseIntakeTriageRequest(body) },
      202,
    );
  }
  const candidate = new RegExp(`^/v1/case-intakes/(${UUID})/resolution-candidates$`).exec(path);
  if (method === 'POST' && candidate) {
    return command(
      'intakes.propose_resolution',
      { intakeId: candidate[1], ...parseRecordResolutionCandidateRequest(body) },
      201,
    );
  }
  const resolve = new RegExp(`^/v1/case-intakes/(${UUID})/resolve$`).exec(path);
  if (method === 'POST' && resolve) {
    return command(
      'intakes.resolve',
      { intakeId: resolve[1], ...parseResolveCaseIntakeRequest(body) },
      200,
    );
  }
  const graph = new RegExp(`^/v1/cases/(${UUID})/graph$`).exec(path);
  if (method === 'GET' && graph) {
    return query('cases.graph', {
      caseId: graph[1],
      ...listQueryInput(listQuery),
    });
  }
  return undefined;
}
