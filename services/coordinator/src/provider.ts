export interface ProviderDispatchRequest {
  attemptId?: string;
  dispatchToken?: string;
  provider: string;
  operation: string;
  credentialAccount: string;
  idempotencyKey: string;
  inputSha256: string;
}

export interface ProviderDispatchResult {
  status: 'succeeded' | 'failed' | 'timeout';
}

export interface ProviderStatusRequest {
  attemptId?: string;
  dispatchToken?: string;
  provider: string;
  operation: string;
  credentialAccount: string;
  idempotencyKey: string;
}

export interface ActionProviderAdapter {
  dispatch(request: ProviderDispatchRequest): Promise<ProviderDispatchResult>;
  lookupStatus(request: ProviderStatusRequest): Promise<'applied' | 'not_applied' | 'unknown'>;
}

export interface FakeProviderState {
  calls: ProviderDispatchRequest[];
  nextDispatch: Map<string, ProviderDispatchResult['status']>;
  nextStatus: Map<string, 'applied' | 'not_applied' | 'unknown'>;
}

function keyOf(request: { operation: string; idempotencyKey: string }): string {
  return `${request.operation}:${request.idempotencyKey}`;
}

export function createFakeProviderAdapter(): ActionProviderAdapter & FakeProviderState {
  const state: FakeProviderState = {
    calls: [],
    nextDispatch: new Map(),
    nextStatus: new Map(),
  };
  return {
    ...state,
    async dispatch(request) {
      state.calls.push(request);
      const status = state.nextDispatch.get(keyOf(request)) ?? 'succeeded';
      if (status === 'timeout') {
        return { status: 'timeout' };
      }
      return { status };
    },
    async lookupStatus(request) {
      return state.nextStatus.get(keyOf(request)) ?? 'unknown';
    },
  };
}
