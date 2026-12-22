import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { DYNAMIC_FIXTURE_PORTS, freeResourcePort } from './resource-abi-fixture.helpers.ts';

const lockDir = join(tmpdir(), 'agentdb-fixture-ports');
const lockFor = (port: number) => join(lockDir, `${port}.lock`);
const { first, last } = DYNAMIC_FIXTURE_PORTS;

it('hands out distinct reserved ports and records this process as their holder', async () => {
  const ports = [await freeResourcePort(), await freeResourcePort(), await freeResourcePort()];
  expect(new Set(ports).size).toBe(3);
  for (const port of ports) {
    expect(port).toBeGreaterThanOrEqual(first);
    expect(port).toBeLessThanOrEqual(last);
    // Inside the block ci.yml removes from ephemeral allocation (55432-55799).
    expect(port).toBeGreaterThanOrEqual(55432);
    expect(port).toBeLessThanOrEqual(55799);
    expect(readFileSync(lockFor(port), 'utf8')).toBe(String(process.pid));
  }
});

it('skips ports locked by a live process and reclaims locks left by a dead one', async () => {
  mkdirSync(lockDir, { recursive: true });
  const size = last - first + 1;
  const next = first + (process.pid % size);
  const candidates = Array.from({ length: size }, (_, i) => first + ((next - first + i) % size));
  const free = candidates.filter((port) => !existsSync(lockFor(port)));
  expect(free.length).toBeGreaterThanOrEqual(2);
  const [liveLocked, deadLocked] = free as [number, number];
  // The parent of this test process is alive and is not this process.
  writeFileSync(lockFor(liveLocked), String(process.ppid));
  // PID 2^22 + 1 is above Linux pid_max, so no process can hold it.
  writeFileSync(lockFor(deadLocked), String(4_194_305));
  try {
    const claimed: number[] = [];
    for (let i = 0; i < size; i++) {
      const port = await freeResourcePort().catch(() => undefined);
      if (port === undefined) break;
      claimed.push(port);
      if (port === deadLocked) break;
    }
    expect(claimed).not.toContain(liveLocked);
    expect(claimed).toContain(deadLocked);
    expect(readFileSync(lockFor(deadLocked), 'utf8')).toBe(String(process.pid));
  } finally {
    if (readFileSync(lockFor(liveLocked), 'utf8') === String(process.ppid))
      writeFileSync(lockFor(liveLocked), '0'); // Stale for any later run.
  }
});
