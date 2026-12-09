// Test-only installed host module: one delivery principal and an idle backend.
export async function createMessageHost() {
  return {
    registrations: [
      {
        identity: {
          scope: 'tenant',
          tenantId: 't',
          principalId: 'p',
          requestId: 'r',
          correlationId: 'c',
        },
        backend: { reconcile: async () => 0, runOne: async () => false },
      },
    ],
    concurrency: 2,
    pollIntervalMs: 20,
    close: async () => undefined,
  };
}
