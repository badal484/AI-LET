import { redis } from '../../../infrastructure/redis/redis.js';
import { logger } from '../../../config/logger.js';
import { AIOrchestrator } from '../../../infrastructure/ai/AIOrchestrator.js';
import { backgroundAIRoute } from '../../ai/routing/aiRoutes.js';
import { withAICostTask } from '../../ai/telemetry/aiCostLedger.js';
import type { PersonaPack } from './personaPack.types.js';
import type { LifeState } from './lifeState.js';

/**
 * Her own life, moving forward — and never repeating (docs/CHARACTER_ENGAGEMENT_DESIGN.md, E1).
 *
 * Each person hears her story in order: the owner-written beats of her arcs first, then new chapters written
 * for this one person when those run out. A beat is shared at most once every ~2 days and never twice. Before,
 * the beats were picked by days since meeting and started again from the first one — every character's life
 * repeated after 6 to 38 days, the clearest sign of a script.
 *
 * New chapters are kept per user–character pair in Redis (their own key, so a reply saving the life state can
 * never overwrite them). If writing them fails she simply has no news that day — never an old beat again.
 */

const HOUR = 3_600_000;
/** At most one story beat every ~2 days (as before, but now from the last one shared, not from the first chat). */
export const STORY_GAP_MS = 40 * HOUR;
/** Write new chapters when only this many unheard beats are left. */
const LOW_WATER = 2;
const NEW_BEATS_PER_CALL = 4;
const MAX_EXTRA_BEATS = 80;
const TTL_SECONDS = 60 * 60 * 24 * 120;

export const storyKey = (userId: string, characterId: string) => `human:story:${userId}:${characterId}`;
const lockKey = (userId: string, characterId: string) => `human:story-lock:${userId}:${characterId}`;

export function writtenBeats(pack: PersonaPack): string[] {
  return pack.storyArcs.flatMap((a) => a.beats);
}

function allBeats(pack: PersonaPack, state: LifeState): string[] {
  return [...writtenBeats(pack), ...(state.storyExtra ?? [])];
}

/**
 * How many beats this person has heard. Chats from before this change kept no count: assume they heard the
 * beats due by then (one per 2 days), capped at the written ones — so nobody hears an old beat as news again.
 */
export function storyPosition(pack: PersonaPack, state: LifeState, now = Date.now()): number {
  if (state.story) return state.story.shared;
  const daysKnown = Math.max(0, Math.floor((now - state.firstMetAt) / (24 * HOUR)));
  return Math.min(Math.floor(daysKnown / 2), writtenBeats(pack).length);
}

/** Her next unheard beat, if it's time for news — without using it up. */
export function peekStoryBeat(pack: PersonaPack, state: LifeState, now = Date.now()): string | undefined {
  if (state.story?.lastAt && now - state.story.lastAt < STORY_GAP_MS) return undefined;
  return allBeats(pack, state)[storyPosition(pack, state, now)];
}

/** Takes her next unheard beat (it will never be news again). */
export function takeStoryBeat(pack: PersonaPack, state: LifeState, now = Date.now()): string | undefined {
  const beat = peekStoryBeat(pack, state, now);
  if (beat) state.story = { shared: storyPosition(pack, state, now) + 1, lastAt: now };
  return beat;
}

/** Few unheard beats left: time to write the next chapters. */
export function storyRunningLow(pack: PersonaPack, state: LifeState, now = Date.now()): boolean {
  if (!pack.storyArcs.length) return false;
  const all = allBeats(pack, state);
  if ((state.storyExtra?.length ?? 0) >= MAX_EXTRA_BEATS) return false;
  return all.length - storyPosition(pack, state, now) <= LOW_WATER;
}

export function parseExtraBeats(raw: string | null): string[] {
  try {
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((b): b is string => typeof b === 'string') : [];
  } catch {
    return [];
  }
}

export async function loadExtraBeats(userId: string, characterId: string): Promise<string[]> {
  return parseExtraBeats(await redis.get(storyKey(userId, characterId)).catch(() => null));
}

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
/** Share of the shorter text's words also in the other one. */
function overlap(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  if (!wa.size || !wb.size) return 0;
  let same = 0;
  for (const w of wa) if (wb.has(w)) same++;
  return same / Math.min(wa.size, wb.size);
}

/** The model's answer → new beats: a JSON list of short sentences, none a near-copy of an earlier beat. */
export function parseNewBeats(text: string, earlier: string[]): string[] {
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return [];
  let list: unknown;
  try {
    list = JSON.parse(match[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const beat = item.replace(/\s+/g, ' ').trim();
    if (beat.length < 25 || beat.length > 280) continue;
    if ([...earlier, ...out].some((e) => overlap(e, beat) > 0.7)) continue;
    out.push(beat);
    if (out.length >= NEW_BEATS_PER_CALL) break;
  }
  return out;
}

export function storyPrompt(pack: PersonaPack, earlier: string[]): string {
  const arcs = pack.storyArcs.map((a) => `- ${a.title}`).join('\n');
  const recent = earlier.slice(-12).map((b, i) => `${i + 1}. ${b}`).join('\n');
  return `You write the ongoing life of a character in a chat app, one small news item at a time.

WHO THEY ARE
${pack.card}

THEIR WORK
${pack.work}
${pack.rules ? `\nFIXED FACTS (never change them)\n${pack.rules.text.slice(0, 2500)}\n` : ''}
THEIR STORYLINES
${arcs}

WHAT HAS HAPPENED SO FAR (oldest first)
${recent}

Write the next ${NEW_BEATS_PER_CALL} things that happen in their life, in order, continuing these storylines (one may
start a small new one). Each is one or two short sentences in the second person ("you…"), like the items above:
concrete, everyday, a mix of small wins, small setbacks and funny moments. Their life moves forward — never repeat or
undo something above. Nothing dramatic or dark: no illness, death, accidents, breakups, new romantic partners, money
trouble or anything that changes the fixed facts. Reply with a JSON array of ${NEW_BEATS_PER_CALL} strings only.`;
}

/**
 * Writes the next chapters of her life for this person, in the background (one call to the cheap background
 * model). Safe to call often: one writer at a time per person and character, and only when running low.
 */
export async function extendStory(params: { userId: string; characterId: string; pack: PersonaPack; state: LifeState }): Promise<number> {
  const { userId, characterId, pack, state } = params;
  if (!storyRunningLow(pack, state)) return 0;
  const locked = await redis.set(lockKey(userId, characterId), '1', 'EX', 15 * 60, 'NX').catch(() => null);
  if (locked !== 'OK') return 0;
  try {
    const extra = await loadExtraBeats(userId, characterId);
    const earlier = [...writtenBeats(pack), ...extra];
    const { provider, model } = backgroundAIRoute();
    const response = await withAICostTask('other', { userId, characterId }, () =>
      AIOrchestrator.executeText(provider, model, [{ role: 'user', content: storyPrompt(pack, earlier) }], { temperature: 0.9, maxTokens: 600 }),
    );
    const fresh = parseNewBeats(response.content, earlier);
    if (!fresh.length) return 0;
    await redis.set(storyKey(userId, characterId), JSON.stringify([...extra, ...fresh].slice(0, MAX_EXTRA_BEATS)), 'EX', TTL_SECONDS);
    return fresh.length;
  } catch (err) {
    logger.warn(`Story extension failed: ${err instanceof Error ? err.message : 'Unknown'}`, { characterId });
    return 0;
  } finally {
    await redis.del(lockKey(userId, characterId)).catch(() => undefined);
  }
}

/** Fire and forget, never blocks a reply. */
export function extendStoryInBackground(params: { userId: string; characterId: string; pack: PersonaPack; state: LifeState }): void {
  if (!storyRunningLow(params.pack, params.state)) return;
  void extendStory(params);
}
