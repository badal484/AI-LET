/**
 * Where a user is, for the things that must be local: crisis helplines and emergency numbers, UPI (India only),
 * and when "today" ends. Read from the phone's timezone (the app keeps profile.timezone in sync), which says
 * more than the language setting: many Indian phones run in English (United States).
 *
 * Unknown (no timezone yet, or "UTC") counts as India: every account made before the app went worldwide is Indian.
 */

export type Region = 'IN' | 'US' | 'CA' | 'GB' | 'IE' | 'AU' | 'NZ' | 'AE' | 'SG' | 'EU' | 'OTHER';

const EXACT: Record<string, Region> = {
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Europe/London': 'GB',
  'Europe/Belfast': 'GB',
  'Europe/Dublin': 'IE',
  'Pacific/Auckland': 'NZ',
  'Pacific/Chatham': 'NZ',
  'Asia/Dubai': 'AE',
  'Asia/Singapore': 'SG',
  'Pacific/Honolulu': 'US',
  'America/Toronto': 'CA',
  'America/Montreal': 'CA',
  'America/Vancouver': 'CA',
  'America/Edmonton': 'CA',
  'America/Winnipeg': 'CA',
  'America/Regina': 'CA',
  'America/Halifax': 'CA',
  'America/St_Johns': 'CA',
  'America/Moncton': 'CA',
  'America/Whitehorse': 'CA',
  'America/Yellowknife': 'CA',
  'America/Iqaluit': 'CA',
};
const US_ZONES = /^America\/(New_York|Chicago|Denver|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Nome|Adak|Boise|Detroit|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+|Menominee|Metlakatla|Yakutat)$|^US\//;

export function regionFromTimezone(tz: string | null | undefined): Region {
  if (!tz || tz === 'UTC' || tz === 'Etc/UTC' || tz === 'GMT') return 'IN';
  if (EXACT[tz]) return EXACT[tz]!;
  if (US_ZONES.test(tz)) return 'US';
  if (tz.startsWith('Australia/')) return 'AU';
  if (tz.startsWith('Europe/')) return 'EU';
  return 'OTHER';
}

/** UPI and Razorpay work only for Indian users; everyone else pays through Google Play. */
export const upiAvailable = (tz: string | null | undefined) => regionFromTimezone(tz) === 'IN';

export interface SafetyNumbers {
  /** The crisis line as said in a reply, e.g. "988 (call or text, free, 24/7)". */
  helpline: string;
  /** How a reply is recognised as already containing that line. */
  helplineSeen: RegExp;
  emergency: string;
}

/**
 * Free, 24/7 crisis lines (checked Dec 2026; keep in step with https://findahelpline.com). Where we don't know
 * one, findahelpline.com lists the free lines for every country.
 */
const SAFETY: Record<Region, SafetyNumbers> = {
  IN: { helpline: 'Tele-MANAS 14416 (free, 24x7)', helplineSeen: /14416|tele.?manas/i, emergency: '112' },
  US: { helpline: '988 — call or text, free, 24/7', helplineSeen: /\b988\b/, emergency: '911' },
  CA: { helpline: '988 — call or text, free, 24/7', helplineSeen: /\b988\b/, emergency: '911' },
  GB: { helpline: 'Samaritans on 116 123 (free, 24/7)', helplineSeen: /116 ?123|samaritans/i, emergency: '999' },
  IE: { helpline: 'Samaritans on 116 123 (free, 24/7)', helplineSeen: /116 ?123|samaritans/i, emergency: '112' },
  AU: { helpline: 'Lifeline on 13 11 14 (24/7)', helplineSeen: /13 ?11 ?14|lifeline/i, emergency: '000' },
  NZ: { helpline: '1737 — call or text, free, 24/7', helplineSeen: /\b1737\b/, emergency: '111' },
  AE: { helpline: 'the National Mental Support Line on 800 4673 (800 HOPE)', helplineSeen: /800 ?4673|800 ?hope/i, emergency: '999' },
  SG: { helpline: 'Samaritans of Singapore on 1767 (24/7)', helplineSeen: /\b1767\b/, emergency: '995' },
  EU: { helpline: 'a free helpline near you — findahelpline.com lists them all', helplineSeen: /findahelpline/i, emergency: '112' },
  OTHER: { helpline: 'a free helpline near you — findahelpline.com lists them all', helplineSeen: /findahelpline/i, emergency: 'your local emergency number' },
};

export const safetyNumbers = (region: Region): SafetyNumbers => SAFETY[region];

/**
 * Character prompts and safety texts were written for India (Tele-MANAS 14416, emergency 112). Outside India,
 * the same text with that country's numbers, so a character never gives someone in London an Indian helpline.
 */
export function localizeSafetyText(text: string, region: Region): string {
  if (region === 'IN' || !text) return text;
  const s = SAFETY[region];
  return text
    .replace(/(?:India:\s*)?Tele-?MANAS(?:\s+(?:at|on))?\s*(?:helpline\s*)?14416(?:\s*(?:or|\/)\s*1800-891-4416)?(?:\s*\([^)]*\))?/gi, s.helpline)
    .replace(/(?:the\s+)?Tele-?MANAS(?:\s+helpline)?/gi, s.helpline)
    .replace(/\b(?:14416|1800-891-4416)\b/g, s.helpline)
    .replace(/\b112\b/g, s.emergency);
}

/** The calendar day in a timezone ("2026-12-12") and when it ends. India (and unknown) use IST, as before. */
export function localDay(tz: string | null | undefined, now = new Date()): { key: string; resetsAt: Date } {
  const zone = regionFromTimezone(tz) === 'IN' || !tz ? 'Asia/Kolkata' : tz;
  let parts: Record<string, string>;
  try {
    parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
        .formatToParts(now)
        .map((p) => [p.type, p.value]),
    );
  } catch {
    return localDay('Asia/Kolkata', now); // an unknown timezone name
  }
  const key = `${parts['year']}-${parts['month']}-${parts['day']}`;
  // Time left until local midnight (DST changes on that night are off by at most an hour, which is fine here).
  const elapsed = (Number(parts['hour']) * 3600 + Number(parts['minute']) * 60 + Number(parts['second'])) * 1000;
  const resetsAt = new Date(Math.ceil((now.getTime() - elapsed + 86_400_000) / 1000) * 1000);
  return { key, resetsAt };
}
