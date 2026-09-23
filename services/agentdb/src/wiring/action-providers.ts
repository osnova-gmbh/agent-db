import type { CoordinatorCommandPort } from '@agentdb/application';
import { createHttpActionProviderAdapter, type ProviderRegistry } from '@agentdb/coordinator';
interface Binding {
  tenantId: string;
  provider: string;
  credentialAccount: string;
  resourceKey: string;
  endpoint: string;
  agentDbBaseUrl: string;
  operations?: Array<{
    operation: string;
    idempotent: boolean;
    hasStatusLookup: boolean;
    requiresApproval: boolean;
    riskClass: string;
  }>;
}
export async function configureActionProviders(
  commands: CoordinatorCommandPort,
  registry: ProviderRegistry,
  raw: string | undefined,
  testMode: boolean,
): Promise<void> {
  if (!raw) return;
  const bindings: unknown = JSON.parse(raw);
  if (!Array.isArray(bindings) || bindings.length > 256)
    throw new Error('invalid action provider configuration');
  const seen = new Map<string, string>();
  for (const value of bindings) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('invalid action provider binding');
    const b = value as Binding;
    if (
      !/^[0-9a-f-]{36}$/.test(b.tenantId) ||
      ![b.provider, b.credentialAccount, b.resourceKey, b.endpoint, b.agentDbBaseUrl].every(
        (x) => typeof x === 'string' && x.length > 0 && x.length <= 2048,
      )
    )
      throw new Error('invalid action provider binding');
    if (b.operations !== undefined) {
      if (!Array.isArray(b.operations) || b.operations.length > 32)
        throw new Error('invalid provider operations');
      for (const op of b.operations) {
        if (
          typeof op.operation !== 'string' ||
          op.operation.length < 1 ||
          op.operation.length > 64 ||
          typeof op.idempotent !== 'boolean' ||
          typeof op.hasStatusLookup !== 'boolean' ||
          typeof op.requiresApproval !== 'boolean' ||
          !['low', 'medium', 'high'].includes(op.riskClass)
        )
          throw new Error('invalid provider operation');
        await commands.execute({
          name: 'coordinator.providers.operation',
          input: { provider: b.provider, ...op },
          fence: 'host-configuration',
        });
      }
    }
    const route = JSON.stringify([b.endpoint, b.agentDbBaseUrl]);
    if (seen.has(b.provider) && seen.get(b.provider) !== route)
      throw new Error('provider endpoint must be unique');
    if (!seen.has(b.provider))
      registry.register(
        b.provider,
        createHttpActionProviderAdapter({
          endpoint: b.endpoint,
          agentDbBaseUrl: b.agentDbBaseUrl,
          allowLoopbackHttp: testMode,
        }),
      );
    seen.set(b.provider, route);
    await commands.execute({
      name: 'coordinator.providers.configure',
      input: {
        tenantId: b.tenantId,
        provider: b.provider,
        credentialAccount: b.credentialAccount,
        resourceKey: b.resourceKey,
      },
      fence: 'host-configuration',
    });
  }
}
