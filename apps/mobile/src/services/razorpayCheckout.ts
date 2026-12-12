import RazorpayCheckout from 'react-native-razorpay';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api/client.js';
import { useAuthStore } from '../stores/authStore.js';

import { darkThemeColors } from '../theme/index.js';
/**
 * Paying with UPI / cards / netbanking through Razorpay (India), offered next to Google Play through Play's
 * user choice billing. The flow the person sees: Razorpay's sheet → their UPI app → one PIN → done.
 * For Premium that one PIN pays ₹1 and sets up UPI Autopay (₹499 a month from tomorrow).
 * The server checks every payment with Razorpay before anything is granted.
 */

export interface UpiConfig {
  /** The Premium screen's face: the character chosen in admin Settings, with their current photo. */
  face?: { name: string; avatarUrl: string } | null;
  /** Up to two faces shown behind the main one. */
  sideFaces?: Array<{ name: string; avatarUrl: string }>;
  enabled: boolean;
  keyId: string | null;
  userChoiceBilling: boolean;
  eligibleForTrial?: boolean;
  premium: { firstDayMinorUnits: number; monthlyMinorUnits: number };
  coinPacks: Array<{ id: string; coins: number; amountMinorUnits: number }>;
}

const UPI_CONFIG_CACHE_KEY = '@lovira/upi_config';
let cached: { at: number; config: UpiConfig } | null = null;

// Immediately hydrate cache from persistent storage so it is available synchronously on app boot
void AsyncStorage.getItem(UPI_CONFIG_CACHE_KEY).then(raw => {
  if (raw && !cached) {
    try {
      const data = JSON.parse(raw);
      if (data && typeof data === 'object') {
        cached = { at: Date.now(), config: data as UpiConfig };
      }
    } catch {}
  }
}).catch(() => undefined);

export function getCachedUpiConfig(): UpiConfig | null {
  return cached?.config ?? null;
}

export async function loadUpiConfig(force = false): Promise<UpiConfig | null> {
  if (!force && cached && Date.now() - cached.at < 5 * 60_000) return cached.config;
  try {
    const res = await api.get('/billing/razorpay/config');
    const config = res.data.data as UpiConfig;
    cached = { at: Date.now(), config };
    void AsyncStorage.setItem(UPI_CONFIG_CACHE_KEY, JSON.stringify(config)).catch(() => undefined);
    void flushPendingPaymentConfirmation();
    return cached.config;
  } catch {
    return cached?.config ?? null;
  }
}

export const rupees = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: minor % 100 ? 2 : 0 })}`;

export type PayIntent = { kind: 'premium' } | { kind: 'coins'; packId: string };
export type PayResult = { ok: boolean; message?: string };
/** Opens Razorpay straight on this method (fewer taps); they can still switch inside the sheet. */
export type PayMethod = 'upi' | 'card';

const BRAND = { name: 'Loveek', theme: { color: darkThemeColors.textPrimary } };
/** The Loveek heart on Razorpay's checkout (only when served over HTTPS, avoiding cleartext HTTP issues on Android). */
const brandFor = (started: Record<string, unknown>) => {
  const logo = typeof started['logoUrl'] === 'string' && started['logoUrl'].startsWith('https://') ? started['logoUrl'] : undefined;
  return { ...BRAND, ...(logo && { image: logo }) };
};

function prefill(method?: PayMethod) {
  const user = useAuthStore.getState().user;
  const p: Record<string, string> = {};
  if (user?.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) && !user.email.endsWith('.local')) {
    p['email'] = user.email;
  }
  if (user?.profile?.displayName?.trim()) {
    p['name'] = user.profile.displayName.trim();
  }
  if (method) {
    p['method'] = method;
  }
  return p;
}

/**
 * A curated sheet: UPI apps first (GPay, PhonePe, Paytm…), then cards (and netbanking for coins).
 * Default blocks remain enabled as a fallback so Razorpay can always render supported instruments for Autopay/mandates.
 */
function shortSheet(kind: PayIntent['kind']) {
  const other = kind === 'coins' ? [{ method: 'card' }, { method: 'netbanking' }] : [{ method: 'card' }];
  return {
    remember_customer: true,
    config: {
      display: {
        blocks: {
          upi: { name: 'Pay with UPI', instruments: [{ method: 'upi' }] },
          other: { name: kind === 'coins' ? 'Card or netbanking' : 'Card', instruments: other },
        },
        sequence: ['block.upi', 'block.other'],
        preferences: { show_default_blocks: true },
      },
    },
  };
}

const PENDING_PAYMENT_KEY = '@lovira/pending_payment_confirm';

export async function flushPendingPaymentConfirmation(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_PAYMENT_KEY);
    if (!raw) return;
    const body = JSON.parse(raw);
    if (body && typeof body === 'object') {
      const ok = await confirmWithServer(body as Record<string, string | undefined>);
      if (ok) {
        await AsyncStorage.removeItem(PENDING_PAYMENT_KEY);
      }
    }
  } catch {}
}

/** Confirms with the server; retried a few times on a bad connection (the webhook also confirms it). */
async function confirmWithServer(body: Record<string, string | undefined>): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await api.post('/billing/razorpay/confirm', body);
      return true;
    } catch (err) {
      // Refused by the server (bad signature, another account…): retrying won't help. Network trouble: retry.
      const code = (err as { code?: string }).code;
      if (code && code !== 'NETWORK_ERROR' && code !== 'INTERNAL_SERVER_ERROR') return false;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  return false;
}

/** Opens Razorpay for Premium or a coin pack. `googleToken` comes from Google's choice screen (user choice billing). */
export async function payWithRazorpay(intent: PayIntent, googleToken?: string, method?: PayMethod): Promise<PayResult> {
  await flushPendingPaymentConfirmation().catch(() => undefined);
  let started: Record<string, unknown>;
  try {
    started =
      intent.kind === 'premium'
        ? (await api.post('/billing/razorpay/premium', { googleToken })).data.data
        : (await api.post('/billing/razorpay/coins', { packId: intent.packId, googleToken })).data.data;
  } catch (err) {
    // The API client rejects with the server's error itself ({ code, message }), not an axios response.
    const e = err as { code?: string; message?: string };
    const msg = e.code === 'NETWORK_ERROR' || !e.message ? undefined : e.message;
    return { ok: false, message: msg ?? "Couldn't start the payment — check your connection and try again." };
  }

  const options =
    intent.kind === 'premium'
      ? {
          key: String(started['keyId']),
          subscription_id: String(started['subscriptionId']),
          currency: 'INR',
          amount: Number(started['firstDayMinorUnits']) || (started['isTrial'] ? 100 : 49_900),
          recurring: 1,
          description: started['isTrial']
            ? `Premium · ${rupees(Number(started['firstDayMinorUnits']))} today, then ${rupees(Number(started['monthlyMinorUnits']))}/month`
            : `Premium · ${rupees(Number(started['monthlyMinorUnits']))}/month`,
          ...brandFor(started),
          ...shortSheet('premium'),
          prefill: prefill(method),
        }
      : {
          key: String(started['keyId']),
          order_id: String(started['orderId']),
          amount: Number(started['amountMinorUnits']),
          currency: 'INR',
          description: `${Number(started['coins']).toLocaleString('en-IN')} coins`,
          ...brandFor(started),
          ...shortSheet('coins'),
          prefill: prefill(method),
        };

  let paid: { razorpay_payment_id: string; razorpay_signature: string; razorpay_subscription_id?: string; razorpay_order_id?: string };
  try {
    paid = await RazorpayCheckout.open(options);
  } catch (err) {
    const e = err as { code?: number; description?: string; error?: { description?: string; reason?: string } };
    const text = `${e.description ?? ''} ${e.error?.description ?? ''} ${e.error?.reason ?? ''}`.trim();
    if (e.code === 0 || e.code === 2 || /cancel/i.test(text)) return { ok: false }; // they closed it
    const detail = e.description || e.error?.description || e.error?.reason;
    return {
      ok: false,
      message: detail
        ? `Payment error: ${detail}`
        : 'The payment didn’t go through. If money was taken, it’s refunded automatically — please try again.',
    };
  }

  const pendingPayload: Record<string, string | undefined> = {
    kind: intent.kind,
    paymentId: paid.razorpay_payment_id,
    signature: paid.razorpay_signature,
    subscriptionId: intent.kind === 'premium' ? paid.razorpay_subscription_id ?? String(started['subscriptionId']) : undefined,
    orderId: intent.kind === 'coins' ? paid.razorpay_order_id ?? String(started['orderId']) : undefined,
  };

  void AsyncStorage.setItem(PENDING_PAYMENT_KEY, JSON.stringify(pendingPayload)).catch(() => undefined);

  const ok = await confirmWithServer(pendingPayload);
  if (ok) {
    void AsyncStorage.removeItem(PENDING_PAYMENT_KEY).catch(() => undefined);
  }
  return ok
    ? { ok: true }
    : { ok: false, message: 'Payment received — it can take a minute to show. You won’t be charged twice.' };
}

export async function cancelUpiPremium(): Promise<{ ok: boolean; premiumUntil?: string; message?: string }> {
  try {
    const res = await api.post('/billing/razorpay/cancel', {});
    return { ok: true, premiumUntil: res.data.data.premiumUntil };
  } catch {
    return { ok: false, message: "Couldn't cancel right now — please try again in a moment." };
  }
}
