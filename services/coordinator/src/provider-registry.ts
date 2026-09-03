import type { ActionProviderAdapter } from './provider.js';

export interface ProviderRegistry {
  register(provider: string, adapter: ActionProviderAdapter): void;
  resolve(provider: string): ActionProviderAdapter | undefined;
  has(provider: string): boolean;
}

export function createProviderRegistry(
  initial: Record<string, ActionProviderAdapter> = {},
): ProviderRegistry {
  const adapters = new Map<string, ActionProviderAdapter>(Object.entries(initial));
  return {
    register(provider, adapter) {
      adapters.set(provider, adapter);
    },
    resolve(provider) {
      return adapters.get(provider);
    },
    has(provider) {
      return adapters.has(provider);
    },
  };
}
