// Test-only installed module that fails configuration with a secret-looking message.
export async function createMessageHost() {
  throw new Error('explicit message host configuration required: CANARY_SECRET_5e4d');
}
