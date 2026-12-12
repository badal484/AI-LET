import { AppState } from 'react-native';
import { onlineManager } from '@tanstack/react-query';
import { create } from 'zustand';
import { API_BASE_URL } from '../../config/appInfo.js';
import { nextProbeDelay } from './errorKind.js';

/**
 * Is the Loveek server reachable right now? Not "is Wi-Fi on": a phone can be on Wi-Fi with no internet, or on
 * mobile data that's too weak to load anything. So the app learns it from its own requests: a request that gets
 * no answer marks us offline, and then a tiny check (GET /health/live) runs with backoff until the server answers
 * again. React Query follows this: while offline it pauses fetching, and refetches when we're back.
 */
interface ConnectivityState {
  online: boolean;
  /** Changes each time we come back online, so screens can react ("Back online"). */
  backOnlineAt: number | null;
}

export const useConnectivity = create<ConnectivityState>(() => ({ online: true, backOnlineAt: null }));

let probeTimer: ReturnType<typeof setTimeout> | null = null;
let attempt = 0;

const setOnline = (online: boolean) => {
  const was = useConnectivity.getState().online;
  if (was === online) return;
  useConnectivity.setState({ online, backOnlineAt: online ? Date.now() : useConnectivity.getState().backOnlineAt });
  if (online) {
    attempt = 0;
    if (probeTimer) clearTimeout(probeTimer);
    probeTimer = null;
  } else {
    scheduleProbe();
  }
};

async function probe(): Promise<boolean> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`${API_BASE_URL}/health/live`, { signal: ctrl.signal, headers: { 'Cache-Control': 'no-cache' } });
    return res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

function scheduleProbe() {
  if (probeTimer) return;
  probeTimer = setTimeout(async () => {
    probeTimer = null;
    if (await probe()) setOnline(true);
    else {
      attempt += 1;
      scheduleProbe();
    }
  }, nextProbeDelay(attempt));
}

/** Called by the API client: a request got no answer at all. */
export const reportNetworkFailure = () => setOnline(false);
/** Called by the API client: the server answered (any status). */
export const reportNetworkSuccess = () => setOnline(true);

/** "Try now" from the offline banner. */
export async function checkNow(): Promise<boolean> {
  const ok = await probe();
  if (ok) setOnline(true);
  return ok;
}

let installed = false;
/** Once, at app start: React Query pauses while offline; coming back to the app re-checks at once. */
export function installConnectivity() {
  if (installed) return;
  installed = true;
  onlineManager.setEventListener((setQueryOnline) => {
    setQueryOnline(useConnectivity.getState().online);
    return useConnectivity.subscribe((s) => setQueryOnline(s.online));
  });
  AppState.addEventListener('change', (s) => {
    if (s === 'active' && !useConnectivity.getState().online) {
      attempt = 0;
      void checkNow();
    }
  });
}
