/**
 * Is this phone in India? Read from its timezone, like the server does (many Indian phones run in English (US),
 * so the language setting can't tell). Rupee prices written into the app are shown only there; everywhere
 * else the price comes from Google Play, in the local currency.
 */
export function inIndia(): boolean {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return !tz || tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta' || tz === 'UTC';
  } catch {
    return true;
  }
}

/** A rupee price for India; empty elsewhere (the caller then shows Google Play's local price or no price). */
export const indiaPrice = (inr: string): string => (inIndia() ? inr : '');
