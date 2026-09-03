import { authenticationRequired } from './errors.js';

const MAX_BEARER_TOKEN_LENGTH = 16_384;

export function parseBearerAuthorization(header: string | undefined): string {
  if (!header) {
    throw authenticationRequired('missing authorization header');
  }
  const match = /^Bearer\s+([^\s]+)\s*$/i.exec(header.trim());
  if (!match) {
    throw authenticationRequired('authorization header must use Bearer scheme');
  }
  const token = match[1];
  if (!token || token.length === 0) {
    throw authenticationRequired('missing bearer token');
  }
  if (token.length > MAX_BEARER_TOKEN_LENGTH) {
    throw authenticationRequired('bearer token exceeds size limit');
  }
  return token;
}
