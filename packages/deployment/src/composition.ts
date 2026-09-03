export interface CompositionDiagnostic {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export interface UnconfiguredComposition {
  readonly state: 'unconfigured';
  readonly diagnostics: readonly CompositionDiagnostic[];
}

export type CompositionResult<TConfigured extends { readonly state: 'configured' }> =
  | UnconfiguredComposition
  | TConfigured;

export function unconfiguredComposition(
  diagnostics: readonly CompositionDiagnostic[],
): UnconfiguredComposition {
  return { state: 'unconfigured', diagnostics: [...diagnostics] };
}
