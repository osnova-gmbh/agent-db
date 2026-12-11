#!/usr/bin/env node
// Per-caller concurrency of message sends, from the cogit-core gateway's JSON request log
// (requestLog "all": one INFO line per request with time, principal_id, message_id and
// duration_ms). It answers the question that decides gateway->AgentDB batching
// (docs/proposals/gateway-agentdb-batching.md): how many sends does one caller have in
// flight, and how large would a per-caller batch be for a given window?
//
//   journalctl -u cogit-messaging -o cat --since "<start>" --until "<end>" \
//     | node scripts/message-load/caller-inflight.mjs [--windows 2,5,10]
//
// Reads stdin, prints JSON. It reads only timing and caller ids; lines that are not
// successful message sends (no message_id, or status >= 400) are skipped.
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: { windows: { type: 'string', default: '2,5,10' } },
});
const windows = args.windows.split(',').map(Number);

const byCaller = new Map();
let lines = 0;
let used = 0;
for await (const line of createInterface({ input: process.stdin })) {
  lines++;
  let r;
  try {
    r = JSON.parse(line.slice(line.indexOf('{')));
  } catch {
    continue;
  }
  if (r.msg !== 'request' || !r.message_id || !r.principal_id || !(Number(r.status) < 400))
    continue;
  const end = Date.parse(r.time);
  const duration = Number(r.duration_ms);
  if (!Number.isFinite(end) || !Number.isFinite(duration)) continue;
  const key = `${r.tenant_id ?? ''}/${r.principal_id}`;
  if (!byCaller.has(key)) byCaller.set(key, []);
  byCaller.get(key).push([end - duration, end]);
  used++;
}

const pct = (sorted, p) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0;
const summary = (values) => {
  const s = [...values].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / (s.length || 1);
  return {
    mean: Math.round(mean * 100) / 100,
    p50: pct(s, 50),
    p95: pct(s, 95),
    max: s[s.length - 1] ?? 0,
  };
};

// In flight at each send's start: same-caller sends whose interval contains that instant.
const inflight = [];
// Batch a per-caller window of w ms would form: sends of the caller that start within w ms
// of the batch's first send (greedy, as a micro-batcher with that window would group them).
const batches = Object.fromEntries(windows.map((w) => [w, []]));
const perCaller = [];
for (const [key, list] of byCaller) {
  list.sort((a, b) => a[0] - b[0]);
  const ends = [];
  for (const [start, end] of list) {
    while (ends.length && ends[0] <= start) ends.shift();
    let i = ends.findIndex((e) => e > end);
    if (i === -1) i = ends.length;
    ends.splice(i, 0, end);
    inflight.push(ends.length);
  }
  for (const w of windows) {
    for (let i = 0; i < list.length; ) {
      let j = i + 1;
      while (j < list.length && list[j][0] - list[i][0] <= w) j++;
      batches[w].push(j - i);
      i = j;
    }
  }
  const span = (list[list.length - 1][1] - list[0][0]) / 1000;
  perCaller.push({
    caller: key,
    sends: list.length,
    perSecond: span > 0 ? list.length / span : null,
  });
}

const sendsInBatchesOf = (sizes, min) =>
  sizes.reduce((a, n) => a + (n >= min ? n : 0), 0) / (sizes.reduce((a, n) => a + n, 0) || 1);
perCaller.sort((a, b) => b.sends - a.sends);
console.log(
  JSON.stringify(
    {
      lines,
      sends: used,
      callers: byCaller.size,
      inflightPerCallerAtSend: summary(inflight),
      shareOfSendsWithAtLeast4InFlight:
        Math.round((inflight.filter((n) => n >= 4).length / (inflight.length || 1)) * 1000) / 1000,
      batchSizeByWindowMs: Object.fromEntries(
        windows.map((w) => [
          w,
          {
            ...summary(batches[w]),
            shareOfSendsInBatchesOf4OrMore:
              Math.round(sendsInBatchesOf(batches[w], 4) * 1000) / 1000,
          },
        ]),
      ),
      busiestCallers: perCaller.slice(0, 5).map((c) => ({
        sends: c.sends,
        perSecond: c.perSecond === null ? null : Math.round(c.perSecond * 10) / 10,
      })),
    },
    null,
    2,
  ),
);
