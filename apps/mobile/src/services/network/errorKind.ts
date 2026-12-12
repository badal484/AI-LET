/**
 * What kind of failure an API error is, so the app reacts the right way:
 *  - "network": no answer at all (offline, timeout, DNS, the server still waking up). Keep the user signed in,
 *    keep what's on screen, retry when the connection is back.
 *  - "auth": the server answered and said this session is no longer valid. Only this signs the user out.
 *  - "server": the server answered with a 5xx. Temporary; retry.
 *  - "other": anything else (a validation error, 404…): show the message.
 */
export type ErrorKind = 'network' | 'auth' | 'server' | 'other';

const NETWORK_CODES = new Set(['NETWORK_ERROR', 'ECONNABORTED', 'ETIMEDOUT', 'ERR_NETWORK', 'ERR_CANCELED', 'ENOTFOUND', 'ECONNREFUSED']);
const AUTH_CODES = new Set(['AUTH_SESSION_EXPIRED', 'UNAUTHORIZED', 'INVALID_TOKEN', 'TOKEN_EXPIRED', 'TOKEN_REVOKED', 'AUTH_REQUIRED', 'INVALID_REFRESH_TOKEN']);

export function errorKind(err: unknown): ErrorKind {
  if (!err || typeof err !== 'object') return 'other';
  const e = err as { code?: unknown; status?: unknown; response?: { status?: unknown } };
  const status = typeof e.response?.status === 'number' ? e.response.status : typeof e.status === 'number' ? e.status : undefined;
  const code = typeof e.code === 'string' ? e.code : undefined;
  // An axios error that never got a response.
  if ('isAxiosError' in e && (e as { isAxiosError?: boolean }).isAxiosError && !e.response) return 'network';
  if (code && NETWORK_CODES.has(code)) return 'network';
  if (status === 401 || (code && AUTH_CODES.has(code))) return 'auth';
  if (status !== undefined && status >= 500) return 'server';
  return 'other';
}

/** Wait before the next reachability check: quick at first, then backing off to at most 30 s. */
export function nextProbeDelay(attempt: number): number {
  const steps = [2000, 3000, 5000, 8000, 13000, 20000];
  return attempt < steps.length ? steps[Math.max(0, attempt)]! : 30000;
}
