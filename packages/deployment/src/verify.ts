export interface VerifierComposition {
  readonly command: 'verify';
  readonly configured: false;
}
export function composeVerifier(): VerifierComposition {
  return { command: 'verify', configured: false };
}
