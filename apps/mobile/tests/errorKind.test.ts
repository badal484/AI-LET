import { describe, expect, it } from 'vitest';
import { errorKind, nextProbeDelay } from '../src/services/network/errorKind';

describe('errorKind', () => {
  it('treats "no answer" as a network problem, never as signed out', () => {
    expect(errorKind({ isAxiosError: true, code: 'ECONNABORTED', message: 'timeout of 3000ms exceeded' })).toBe('network');
    expect(errorKind({ isAxiosError: true, code: 'ERR_NETWORK', message: 'Network Error' })).toBe('network');
    expect(errorKind({ code: 'NETWORK_ERROR', message: 'No internet connection.' })).toBe('network');
    expect(errorKind({ isAxiosError: true, message: 'Network Error' })).toBe('network');
  });

  it('only a server "no" to the session is auth', () => {
    expect(errorKind({ isAxiosError: true, response: { status: 401 } })).toBe('auth');
    expect(errorKind({ code: 'AUTH_SESSION_EXPIRED', message: 'Your session has expired.' })).toBe('auth');
    expect(errorKind({ code: 'INVALID_REFRESH_TOKEN' })).toBe('auth');
  });

  it('5xx is temporary', () => {
    expect(errorKind({ isAxiosError: true, response: { status: 503 } })).toBe('server');
    expect(errorKind({ isAxiosError: true, response: { status: 502 } })).toBe('server');
  });

  it('everything else is shown as is', () => {
    expect(errorKind({ code: 'VALIDATION_ERROR' })).toBe('other');
    expect(errorKind({ isAxiosError: true, response: { status: 404 } })).toBe('other');
    expect(errorKind(null)).toBe('other');
    expect(errorKind('boom')).toBe('other');
  });
});

describe('nextProbeDelay', () => {
  it('checks quickly at first, then backs off to 30 s', () => {
    expect(nextProbeDelay(0)).toBe(2000);
    expect(nextProbeDelay(1)).toBeGreaterThan(nextProbeDelay(0));
    expect(nextProbeDelay(50)).toBe(30000);
    expect(nextProbeDelay(-3)).toBe(2000);
  });
});
