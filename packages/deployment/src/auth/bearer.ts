import { authenticationRequired } from './errors.js';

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
  return token;
}
