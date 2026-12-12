import { describe, expect, it } from 'vitest';
import { localDay, localizeSafetyText, regionFromTimezone, safetyNumbers, upiAvailable } from '../src/shared/region.js';
import { crisisSupportMessages, ensureSafetyLines } from '../src/modules/conversations/human/crisisSupport.js';

describe('worldwide: the user’s country from their phone’s timezone', () => {
  it('reads India, the US, the UK and others; unknown counts as India (every older account is Indian)', () => {
    expect(regionFromTimezone('Asia/Kolkata')).toBe('IN');
    expect(regionFromTimezone('Asia/Calcutta')).toBe('IN');
    expect(regionFromTimezone(null)).toBe('IN');
    expect(regionFromTimezone('UTC')).toBe('IN');
    expect(regionFromTimezone('America/New_York')).toBe('US');
    expect(regionFromTimezone('America/Indiana/Indianapolis')).toBe('US');
    expect(regionFromTimezone('America/Toronto')).toBe('CA');
    expect(regionFromTimezone('Europe/London')).toBe('GB');
    expect(regionFromTimezone('Australia/Sydney')).toBe('AU');
    expect(regionFromTimezone('Europe/Berlin')).toBe('EU');
    expect(regionFromTimezone('Asia/Tokyo')).toBe('OTHER');
  });

  it('UPI only in India', () => {
    expect(upiAvailable('Asia/Kolkata')).toBe(true);
    expect(upiAvailable('America/Chicago')).toBe(false);
  });
});

describe('worldwide: someone in crisis gets their own country’s helpline', () => {
  it('India keeps Tele-MANAS 14416 and 112 (Hinglish too)', () => {
    expect(crisisSupportMessages('jeene ka mann nahi karta', 'female').join(' ')).toMatch(/14416/);
    expect(crisisSupportMessages('I want to die', null, 'IN').join(' ')).toMatch(/14416.*112/);
  });

  it('the US gets 988 and 911, the UK Samaritans and 999 — never an Indian number', () => {
    const us = crisisSupportMessages('I want to end it', null, 'US').join(' ');
    expect(us).toMatch(/988/);
    expect(us).toMatch(/911/);
    expect(us).not.toMatch(/14416|112/);
    const uk = crisisSupportMessages('I want to end it', null, 'GB').join(' ');
    expect(uk).toMatch(/116 123/);
    expect(uk).not.toMatch(/14416/);
  });

  it('a reply that missed the helpline gets the local one added; one that has it is left alone', () => {
    expect(ensureSafetyLines(['I am here with you'], ['crisis'], 'i want to die', null, 'US').join(' ')).toMatch(/988/);
    expect(ensureSafetyLines(['please call or text 988 right now', 'are you safe?'], ['crisis'], 'i want to die', null, 'US')).toHaveLength(2);
    expect(ensureSafetyLines(['ok'], ['emergency'], 'chest pain', null, 'AU').join(' ')).toMatch(/\b000\b/);
  });

  it('character prompts written for India get the local numbers', () => {
    const prompt = 'stay with them and give Tele-MANAS 14416 (free, 24x7); in immediate danger, 112.';
    expect(localizeSafetyText(prompt, 'IN')).toBe(prompt);
    const us = localizeSafetyText(prompt, 'US');
    expect(us).toContain(safetyNumbers('US').helpline);
    expect(us).toContain('911');
    expect(us).not.toMatch(/14416|Tele-?MANAS|\b112\b/);
  });
});

describe('worldwide: "today" ends at the user’s own midnight', () => {
  const at = new Date('2026-12-12T03:30:00Z'); // 09:00 in India, 22:30 the day before in New York
  it('India: today until midnight IST (as before)', () => {
    const d = localDay('Asia/Kolkata', at);
    expect(d.key).toBe('2026-12-12');
    expect(d.resetsAt.toISOString()).toBe('2026-12-12T18:30:00.000Z');
  });
  it('New York: still the 11th, ends at midnight New York time', () => {
    const d = localDay('America/New_York', at);
    expect(d.key).toBe('2026-12-11');
    expect(d.resetsAt.toISOString()).toBe('2026-12-12T05:00:00.000Z');
  });
  it('an unknown timezone name falls back to India', () => {
    expect(localDay('Mars/Olympus', at).key).toBe('2026-12-12');
  });
});
