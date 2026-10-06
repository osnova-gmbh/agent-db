import { spawn } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initializeApplication } from '../../packages/deployment/src/index.ts';
import { startFreshApplicationDeployment } from './application-initialization.helpers.ts';

describe('fresh application setup and recovery', () => {
  let deployment: Awaited<ReturnType<typeof startFreshApplicationDeployment>>;
  const handoffPath = process.env['AGENTDB_APPLICATION_BINDING_HANDOFF_PATH'];
  let handoffWritten = false;

  beforeAll(async () => {
    deployment = await startFreshApplicationDeployment();
  }, 240_000);

  afterAll(async () => {
    try {
      await deployment?.stop();
    } finally {
      if (handoffPath && handoffWritten) await rm(handoffPath, { force: true });
    }
  }, 120_000);

  it('creates one binding under concurrent requests and recovers the same identities', async () => {
    const { config, observer, request } = deployment;
    expect((await observer.query('SELECT tenant_id FROM core.tenants')).rows).toEqual([]);
    expect((await observer.query('SELECT workspace_id FROM core.workspaces')).rows).toEqual([]);
    expect((await observer.query('SELECT binding_id FROM core.application_bindings')).rows).toEqual(
      [],
    );
    const concurrent = await Promise.allSettled([
      initializeApplication(
        { ...config, application_name: `${request.applicationKey}-a` },
        request,
      ),
      initializeApplication(
        { ...config, application_name: `${request.applicationKey}-b` },
        request,
      ),
    ]);
    const fulfilled = concurrent.filter((result) => result.status === 'fulfilled');
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);
    const binding = fulfilled[0]!.value;
    for (const result of concurrent) {
      if (result.status === 'fulfilled') expect(result.value).toEqual(binding);
      else {
        // Deployment deliberately fails fast while another migrator owns the global lock.
        expect(result.reason).toMatchObject({
          message: 'core migration advisory lock is held',
        });
        expect(await initializeApplication(config, request)).toEqual(binding);
      }
    }
    expect(await initializeApplication(config, request)).toEqual(binding);
    expect(binding).toMatchObject({
      applicationKey: request.applicationKey,
      operatorPrincipalId: request.operatorPrincipalId,
      revision: 1,
      status: 'active',
      schemaName: `tenant_t_${binding.tenantId.replaceAll('-', '')}`,
    });
    const tenants = await observer.query('SELECT tenant_id,lifecycle FROM core.tenants');
    expect(tenants.rows).toEqual([{ tenant_id: binding.tenantId, lifecycle: 'active' }]);
    const workspaces = await observer.query(
      'SELECT tenant_id,workspace_id,is_default,lifecycle FROM core.workspaces',
    );
    expect(workspaces.rows).toEqual([
      {
        tenant_id: binding.tenantId,
        workspace_id: binding.workspaceId,
        is_default: true,
        lifecycle: 'active',
      },
    ]);
    const bindings = await observer.query('SELECT binding_id FROM core.application_bindings');
    expect(bindings.rows).toEqual([{ binding_id: binding.bindingId }]);
    const schemas = await observer.query(
      'SELECT s.tenant_id,s.schema_name FROM core.tenant_domain_schemas s JOIN pg_namespace n ON n.nspname=s.schema_name',
    );
    expect(schemas.rows).toEqual([
      { tenant_id: binding.tenantId, schema_name: binding.schemaName },
    ]);
    const members = await observer.query(
      'SELECT tenant_id,principal_id,workspace_id,role_name FROM core.memberships WHERE revoked_at IS NULL AND valid_from<=clock_timestamp() AND (valid_until IS NULL OR valid_until>clock_timestamp())',
    );
    expect(members.rows).toEqual([
      {
        tenant_id: binding.tenantId,
        principal_id: binding.operatorPrincipalId,
        workspace_id: binding.workspaceId,
        role_name: 'tenant_admin',
      },
    ]);
    const events = await observer.query(
      "SELECT event_id FROM core.events WHERE tenant_id=$1 AND type_key='application.bound'",
      [binding.tenantId],
    );
    expect(events.rows).toHaveLength(1);

    await expect(
      initializeApplication(config, {
        ...request,
        applicationKey: `${request.applicationKey}-other`,
        operatorPrincipalId: deployment.otherOperatorPrincipalId,
        slug: `${request.slug}-other`,
      }),
    ).rejects.toThrow('tenant_selection_required');
    const attached = await initializeApplication(config, {
      applicationKey: `${request.applicationKey}-attached`,
      mode: 'attach',
      tenantId: binding.tenantId,
      operatorPrincipalId: request.operatorPrincipalId,
    });
    expect(attached.tenantId).toBe(binding.tenantId);
    expect(attached.workspaceId).toBe(binding.workspaceId);
    expect(attached.bindingId).not.toBe(binding.bindingId);
    expect((await observer.query('SELECT tenant_id FROM core.tenants')).rows).toHaveLength(1);
    expect((await observer.query('SELECT membership_id FROM core.memberships')).rows).toHaveLength(
      1,
    );

    // The coordinator's real Core persistence proof runs before this owned fixture is stopped.
    const proofScript = process.env['AGENTDB_APPLICATION_BINDING_PROOF_SCRIPT'];
    if (handoffPath) {
      await writeFile(handoffPath, JSON.stringify({ config, request, binding }), {
        flag: 'wx',
        mode: 0o600,
      });
      handoffWritten = true;
      if (proofScript) {
        const executable = process.env['AGENTDB_APPLICATION_BINDING_PROOF_EXECUTABLE'];
        if (!executable) throw new Error('Core binding proof requires its executable');
        const child = spawn(
          executable,
          [proofScript, '--agentdb', fileURLToPath(new URL('../..', import.meta.url))],
          {
            shell: false,
            windowsHide: true,
            stdio: 'ignore',
            env: process.env,
          },
        );
        const exitCode = await new Promise<number | null>((resolve, reject) => {
          const timeout = setTimeout(() => {
            child.kill();
            reject(new Error('Core binding proof timed out'));
          }, 180_000);
          child.once('error', (error) => {
            clearTimeout(timeout);
            reject(error);
          });
          child.once('exit', (code) => {
            clearTimeout(timeout);
            resolve(code);
          });
        });
        expect(exitCode).toBe(0);
      }
    } else if (proofScript) throw new Error('Core binding proof requires a private handoff path');
  }, 240_000);
});
