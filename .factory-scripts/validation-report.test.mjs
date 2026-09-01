import assert from 'node:assert/strict';
import { mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  FAILED_TAIL_BYTES,
  MAX_REPORT_BYTES,
  CANDIDATE_FAILURE_EXIT,
  VALIDATION_GATES,
  createValidationReport,
  patchDigest,
  recordValidationEntry,
  redactValidationOutput,
  validateValidationReport,
  writeValidationReport,
} from './validation-report.mjs';

const baseSha = 'a'.repeat(40);
const patchSha256 = 'b'.repeat(64);

function report(overrides = {}) {
  return createValidationReport({
    baseSha,
    patchSha256,
    generation: 0,
    candidateKind: 'initial',
    workflowRun: '123',
    workflowAttempt: 1,
    startedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  });
}

const categories = {
  'format:check': 'format',
  lint: 'lint',
  'build+test': 'test',
  'factory-controller-tests': 'test',
  'check:scope': 'static-contract',
  'check:roles': 'static-contract',
  'check:normative': 'static-contract',
  'check:antisuppression': 'static-contract',
};

function recordFailure(
  value,
  { id, category = categories[id], execution = 'candidate', confirmationExit, ...entry },
) {
  for (const prior of VALIDATION_GATES.slice(0, VALIDATION_GATES.indexOf(id))) {
    recordValidationEntry(value, {
      id: prior,
      category: categories[prior],
      command: `run ${prior}`,
      exit: 0,
      durationMs: 1,
      stdout: '',
      stderr: '',
      execution: 'candidate',
    });
  }
  return recordValidationEntry(value, {
    id,
    category,
    execution,
    confirmationExit,
    ...entry,
  });
}

test('validation evidence is redacted and bounded', () => {
  const secret = 'github_pat_REALLYSECRET';
  const value = `${'x'.repeat(5000)}\nTOKEN=${secret}\npostgres://user:pass@db/internal`;
  const result = recordFailure(report(), {
    id: 'lint',
    command: 'corepack pnpm run lint',
    exit: CANDIDATE_FAILURE_EXIT,
    confirmationExit: CANDIDATE_FAILURE_EXIT,
    durationMs: 123,
    stdout: value,
    stderr: `api_key=sk-hidden\n${'y'.repeat(5000)}`,
  });

  const serialized = JSON.stringify(result);
  assert.equal(result.failedGate, 'lint');
  assert.equal(result.failureCategory, 'lint');
  assert.equal(result.repairable, true);
  assert.ok(Buffer.byteLength(result.entries.at(-1).evidence.stdoutTail) <= FAILED_TAIL_BYTES);
  assert.ok(Buffer.byteLength(`${serialized}\n`) <= MAX_REPORT_BYTES);
  assert.doesNotMatch(serialized, /REALLYSECRET|user:pass|sk-hidden/);
  assert.match(serialized, /REDACTED/);
  const directory = mkdtempSync(join(tmpdir(), 'factory-report-size-'));
  const path = join(directory, 'validation-report.json');
  writeValidationReport(path, result);
  assert.ok(statSync(path).size <= MAX_REPORT_BYTES);
});

test('container infrastructure exits are not repairable', () => {
  const result = recordFailure(report(), {
    id: 'build+test',
    command: 'corepack pnpm run build',
    exit: 1,
    execution: 'infrastructure',
    durationMs: 5,
    stdout: '',
    stderr: 'docker daemon unavailable',
  });
  assert.equal(result.failureCategory, 'infrastructure');
  assert.equal(result.repairable, false);
});

test('successful validation retains gate evidence without a failure summary', () => {
  const result = recordValidationEntry(report(), {
    id: 'format:check',
    category: 'format',
    command: 'corepack pnpm run format:check',
    exit: 0,
    durationMs: 42,
    stdout: 'clean',
    stderr: '',
  });
  assert.equal(result.failedGate, null);
  assert.equal(result.repairable, null);
  assert.equal(result.entries[0].status, 'passed');
});

for (const [name, id, category, evidence] of [
  ['formatter drift', 'format:check', 'format', 'generated output differs after prettier'],
  ['bare executable ENOENT', 'build+test', 'test', 'spawn pnpm ENOENT'],
  ['lint failure', 'lint', 'lint', 'eslint found one error'],
  ['static contract failure', 'check:scope', 'static-contract', 'scope drift'],
]) {
  test(`${name} is a deterministic repairable candidate failure`, () => {
    const result = recordFailure(report(), {
      id,
      category,
      command: `run ${id}`,
      exit: CANDIDATE_FAILURE_EXIT,
      confirmationExit: CANDIDATE_FAILURE_EXIT,
      durationMs: 10,
      stdout: '',
      stderr: evidence,
    });
    assert.equal(result.repairable, true);
    assert.equal(result.failureCategory, category);
    assert.match(result.entries.at(-1).evidence.stderrTail, new RegExp(evidence));
  });
}

test('a candidate failure that does not repeat is not repairable', () => {
  const result = recordFailure(report(), {
    id: 'format:check',
    command: 'corepack pnpm run format:check',
    exit: CANDIDATE_FAILURE_EXIT,
    confirmationExit: 0,
    durationMs: 10,
    stdout: '',
    stderr: 'transient failure',
  });
  assert.equal(result.repairable, false);
  assert.equal(result.failureCategory, 'nondeterministic');
});

test('report validation rejects identity drift and oversized evidence', () => {
  assert.throws(() => report({ baseSha: 'not-a-sha' }), /base SHA/);
  assert.throws(
    () => report({ generation: 1, candidateKind: 'initial' }),
    /kind disagrees with generation/,
  );
  const result = report();
  result.entries = [
    {
      id: 'format:check',
      category: 'format',
      command: 'format',
      exit: CANDIDATE_FAILURE_EXIT,
      durationMs: 1,
      status: 'failed',
      execution: 'candidate',
      confirmationExit: CANDIDATE_FAILURE_EXIT,
      evidence: { stdoutTail: 'z'.repeat(MAX_REPORT_BYTES), stderrTail: '' },
    },
  ];
  result.failedGate = 'format:check';
  result.failureCategory = 'format';
  result.repairable = true;
  assert.throws(() => validateValidationReport(result), /tail exceeds its byte limit/);
});

test('report validation recomputes classification and enforces gate categories', () => {
  const nondeterministic = recordFailure(report(), {
    id: 'format:check',
    command: 'corepack pnpm run format:check',
    exit: CANDIDATE_FAILURE_EXIT,
    confirmationExit: 0,
    durationMs: 10,
    stdout: '',
    stderr: 'transient failure',
  });
  assert.throws(
    () => validateValidationReport({ ...nondeterministic, repairable: true }),
    /failure summary/,
  );
  assert.throws(
    () =>
      validateValidationReport({
        ...nondeterministic,
        failureCategory: 'format',
      }),
    /failure summary/,
  );

  const wrongCategory = structuredClone(nondeterministic);
  wrongCategory.entries[0].category = 'test';
  assert.throws(
    () => validateValidationReport(wrongCategory),
    /identity is missing or inconsistent/,
  );

  const oversizedTail = structuredClone(nondeterministic);
  oversizedTail.entries[0].evidence.stdoutTail = 'z'.repeat(FAILED_TAIL_BYTES + 1);
  assert.throws(() => validateValidationReport(oversizedTail), /tail exceeds its byte limit/);
});

test('redaction handles credentials and patch digest binds raw bytes', () => {
  const directory = mkdtempSync(join(tmpdir(), 'factory-report-'));
  const path = join(directory, 'change.patch');
  writeFileSync(path, Buffer.from([0, 1, 2, 3]));
  assert.equal(
    patchDigest(path),
    '054edec1d0211f624fed0cbca9d4f9400b0e491c43742af2c5b0abebf0c990d8',
  );
  assert.equal(
    redactValidationOutput(
      'password="hunter2" "api_key": "sk-hidden" Authorization: Bearer jwt-secret ' +
        '{"Authorization":"Bearer json-secret"} postgresql://u:p@db/x ' +
        'AWS_SECRET_ACCESS_KEY=topsecret mysql://user:password@db/prod ' +
        'password="abc\\"VISIBLE" {\\"password\\":\\"hunter2\\"} ' +
        'credentials=opaque-value mysql://:password@db/prod ' +
        '{\\"Authorization\\":\\"Bearer escaped-secret\\"}',
    ),
    'password=REDACTED "api_key": REDACTED Authorization: Bearer REDACTED ' +
      '{"Authorization":"Bearer REDACTED"} postgres://REDACTED ' +
      'AWS_SECRET_ACCESS_KEY=REDACTED mysql://REDACTED password=REDACTED ' +
      '{\\"password\\":\\"REDACTED\\"} credentials=REDACTED mysql://REDACTED ' +
      '{\\"Authorization\\":\\"Bearer REDACTED\\"}',
  );
});

test('redaction handles nested and alternate authorization serialization', () => {
  const nest = (value, depth) => {
    let result = value;
    for (let index = 0; index < depth; index += 1) result = JSON.stringify(result);
    return result;
  };
  for (const [input, sentinel] of [
    [nest({ password: 'PASSWORD_SENTINEL' }, 3), 'PASSWORD_SENTINEL'],
    [nest({ credentials: 'CREDENTIALS_SENTINEL' }, 3), 'CREDENTIALS_SENTINEL'],
    [nest({ Authorization: 'Bearer AUTH_SENTINEL' }, 3), 'AUTH_SENTINEL'],
    ['Authorization=Bearer EQUALS_SENTINEL', 'EQUALS_SENTINEL'],
    [JSON.stringify({ Authorization: ['Bearer ARRAY_SENTINEL'] }), 'ARRAY_SENTINEL'],
    [`log: ${nest({ password: 'PREFIX_PASSWORD' }, 3)}`, 'PREFIX_PASSWORD'],
    [`log: ${nest({ password: 'FIRSTPART SPACE_SENTINEL' }, 3)}`, 'SPACE_SENTINEL'],
    [`log: ${nest({ credentials: 'FIRSTPART,COMMA_SENTINEL' }, 3)}`, 'COMMA_SENTINEL'],
    [`log: ${nest({ Authorization: 'Bearer PREFIX_AUTH' }, 3)}`, 'PREFIX_AUTH'],
    [JSON.stringify([['Authorization', 'Bearer TUPLE_AUTH']]), 'TUPLE_AUTH'],
    ['Authorization: ["Bearer FIRST_AUTH","Bearer SECOND_AUTH"]', 'FIRST_AUTH|SECOND_AUTH'],
  ]) {
    const redacted = redactValidationOutput(input);
    assert.doesNotMatch(redacted, new RegExp(sentinel));
    assert.match(redacted, /REDACTED/);
  }
});
