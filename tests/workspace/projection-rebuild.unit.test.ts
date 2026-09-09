import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { runProjectionRebuild } from '../../services/coordinator/src/main.ts';

const request = {
  projectionKey: 'case.lifecycle' as const,
  tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  scopeId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
};

describe('projection rebuild coordinator handler', () => {
  it('runs the rebuild under one tenant maintenance fence', async () => {
    const execute = vi.fn(async (command: { name: string }) => {
      if (command.name === 'coordinator.maintenance.claim') {
        return { claimId: 'claim-1', generation: 2, token: Buffer.alloc(32) };
      }
      if (command.name === 'coordinator.projection.rebuild') {
        return { projectionCommitment: 'abc', replaced: false };
      }
      return {};
    });
    const result = await runProjectionRebuild(
      { capability: 'coordinator-command', execute },
      'coordinator-a',
      request,
    );
    expect(result).toMatchObject({ projectionCommitment: 'abc' });
    expect(execute.mock.calls.map(([command]) => command.name)).toEqual([
      'coordinator.maintenance.claim',
      'coordinator.projection.rebuild',
      'coordinator.maintenance.finish',
    ]);
    expect(execute).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        input: expect.objectContaining({
          jobKind: 'projection.rebuild',
          resourceType: 'tenant',
          resourceId: request.tenantId,
        }),
      }),
    );
  });

  it('records failure and fails the maintenance claim before rethrowing', async () => {
    const execute = vi.fn(async (command: { name: string }) => {
      if (command.name === 'coordinator.maintenance.claim') {
        return { claimId: 'claim-2', generation: 1, token: Buffer.alloc(32) };
      }
      if (command.name === 'coordinator.projection.rebuild') {
        throw new Error('capability_not_installed: sensitive database detail');
      }
      return {};
    });
    await expect(
      runProjectionRebuild(
        { capability: 'coordinator-command', execute },
        'coordinator-b',
        request,
      ),
    ).rejects.toThrow('capability_not_installed');
    expect(execute.mock.calls.map(([command]) => command.name)).toEqual([
      'coordinator.maintenance.claim',
      'coordinator.projection.rebuild',
      'coordinator.projection.rebuild_failure',
      'coordinator.maintenance.fail',
    ]);
    expect(execute).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        input: expect.objectContaining({ errorCode: 'capability_not_installed' }),
      }),
    );
    expect(execute).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({
        input: expect.objectContaining({ error: { code: 'capability_not_installed' } }),
      }),
    );
  });

  it('does not misreport a completed rebuild when claim settlement fails', async () => {
    const execute = vi.fn(async (command: { name: string }) => {
      if (command.name === 'coordinator.maintenance.claim') {
        return { claimId: 'claim-3', generation: 1, token: Buffer.alloc(32) };
      }
      if (command.name === 'coordinator.projection.rebuild') {
        return { projectionCommitment: 'abc', replaced: true };
      }
      if (command.name === 'coordinator.maintenance.finish') {
        throw new Error('settlement unavailable');
      }
      return {};
    });
    await expect(
      runProjectionRebuild(
        { capability: 'coordinator-command', execute },
        'coordinator-c',
        request,
      ),
    ).rejects.toThrow('settlement unavailable');
    expect(execute.mock.calls.map(([command]) => command.name)).toEqual([
      'coordinator.maintenance.claim',
      'coordinator.projection.rebuild',
      'coordinator.maintenance.finish',
    ]);
  });
});
