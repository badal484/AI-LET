import { describe, expect, it } from 'vitest';
import { prisma } from '../../src/infrastructure/database/prisma.js';
import { createCharacter, createUser } from '../fixtures.js';
import { applyUserTurn, loadLifeState, saveLifeState, type LifeState } from '../../src/modules/conversations/human/lifeState.js';
import { buildHumanPrompt, planReply } from '../../src/modules/conversations/human/compactPrompt.js';
import {
  parseNewBeats,
  peekStoryBeat,
  storyPosition,
  storyRunningLow,
  takeStoryBeat,
  writtenBeats,
  STORY_GAP_MS,
} from '../../src/modules/conversations/human/story.js';
import { kindTextFirstCheck, planTextFirst, WIN_BACK } from '../../src/modules/conversations/human/textFirst.js';
import { personaPackFor } from '../../src/modules/conversations/human/personaPacks/index.js';
import { aanyaMehta } from '../../src/modules/conversations/human/personaPacks/aanya-mehta.js';
import { redis } from '../../src/infrastructure/redis/redis.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const fresh = (overrides: Partial<LifeState> = {}): LifeState => ({
  firstMetAt: Date.now(),
  day: { date: '2026-12-11', told: [], userMoods: [], storyShared: false },
  threads: [],
  ...overrides,
});

describe('E1 — her life never loops', () => {
  it('tells every written beat once, in order, at most one every ~2 days', () => {
    const state = fresh();
    const beats = writtenBeats(aanyaMehta);
    let t = Date.now();
    const heard: string[] = [];
    for (let i = 0; i < beats.length; i++) {
      const b = takeStoryBeat(aanyaMehta, state, t);
      expect(b).toBe(beats[i]);
      heard.push(b!);
      expect(peekStoryBeat(aanyaMehta, state, t + STORY_GAP_MS - HOUR)).toBeUndefined();
      t += STORY_GAP_MS;
    }
    expect(new Set(heard).size).toBe(beats.length);
    // Written beats used up and no new chapters yet: no news — never the first beat again.
    expect(peekStoryBeat(aanyaMehta, state, t)).toBeUndefined();
    expect(storyRunningLow(aanyaMehta, state, t)).toBe(true);
  });

  it('continues with new chapters once the written ones are told', () => {
    const beats = writtenBeats(aanyaMehta);
    const state = fresh({ story: { shared: beats.length }, storyExtra: ['you finally framed your first sold print and hung it above your desk'] });
    expect(takeStoryBeat(aanyaMehta, state)).toMatch(/framed your first sold print/);
    expect(storyPosition(aanyaMehta, state)).toBe(beats.length + 1);
  });

  it('a chat from before this change does not hear old beats as news again', () => {
    const state = fresh({ firstMetAt: Date.now() - 200 * DAY });
    expect(storyPosition(aanyaMehta, state)).toBe(writtenBeats(aanyaMehta).length);
    expect(peekStoryBeat(aanyaMehta, state)).toBeUndefined();
    const young = fresh({ firstMetAt: Date.now() - 4 * DAY });
    expect(storyPosition(aanyaMehta, young)).toBe(2);
  });

  it('keeps only fresh, well-formed new beats from the model', () => {
    const earlier = ['you sold your first print at a Hauz Khas pop-up and could not stop smiling'];
    const out = parseNewBeats(
      'Sure! ["you sold your first print at a Hauz Khas pop-up and could not stop smiling", "short", 42, "your professor asked to use your metro series in her class slides", "a cafe owner in Shahpur Jat wants three of your photos on his wall"]',
      earlier,
    );
    expect(out).toEqual(['your professor asked to use your metro series in her class slides', 'a cafe owner in Shahpur Jat wants three of your photos on his wall']);
    expect(parseNewBeats('no json here', earlier)).toEqual([]);
  });

  it('new chapters live in their own key, never overwritten by saving the life state', async () => {
    const userId = crypto.randomUUID();
    const characterId = crypto.randomUUID();
    await redis.set(`human:story:${userId}:${characterId}`, JSON.stringify(['you got a call back from the gallery']));
    const state = await loadLifeState(userId, characterId);
    expect(state.storyExtra).toEqual(['you got a call back from the gallery']);
    await saveLifeState(userId, characterId, state);
    const raw = JSON.parse((await redis.get(`human:life:${userId}:${characterId}`))!);
    expect(raw.storyExtra).toBeUndefined();
    await redis.del(`human:story:${userId}:${characterId}`, `human:life:${userId}:${characterId}`);
  });
});

describe('E2 — goodbyes leave something open', () => {
  it('asks about their upcoming thing when they have one', () => {
    const state = fresh();
    const notes = applyUserTurn({ state, pack: aanyaMehta, userText: 'kal interview hai, chalo bye', situations: ['bye'], userMood: 'neutral' });
    expect(notes.openLoop).toMatch(/interview/);
    const plan = planReply(['bye'], [], aanyaMehta, { continuity: notes });
    expect(plan.openLoop).toMatch(/interview/);
  });

  it('otherwise teases her next news, and tells it when they come back', () => {
    const now = Date.now();
    const state = fresh();
    const next = peekStoryBeat(aanyaMehta, state, now)!;
    const bye = applyUserTurn({ state, pack: aanyaMehta, userText: 'bye, good night', situations: ['bye'], userMood: 'neutral', now });
    expect(bye.openLoop).toMatch(/something to tell them next time/);
    expect(bye.openLoop).toContain(next);
    // The beat is reserved for the teaser (not offered again as fresh news).
    expect(peekStoryBeat(aanyaMehta, state, now + 3 * DAY)).not.toBe(next);

    const later = now + 10 * HOUR;
    state.day = { date: '2026-12-12', told: [], userMoods: [], storyShared: false };
    const back = applyUserTurn({ state, pack: aanyaMehta, userText: 'hi', situations: ['greeting'], userMood: 'neutral', now: later });
    expect(back.followUp?.kind).toBe('teaser');
    const plan = planReply(['greeting'], [], aanyaMehta, { continuity: back });
    expect(plan.followUp?.kind).toBe('teaser');
    const prompt = buildHumanPrompt({
      pack: aanyaMehta,
      userName: 'Sam',
      memoriesText: '',
      relationshipText: '',
      moment: { mood: 'calm', description: '' },
      situations: ['greeting'],
      plan,
    });
    expect(prompt).toContain('you had something to tell them');
    expect(prompt).toContain(next);
  });

  it('no teaser when they were having a hard day', () => {
    const state = fresh({ day: { date: '2026-12-11', told: [], userMoods: ['low'], storyShared: false } });
    const notes = applyUserTurn({ state, pack: aanyaMehta, userText: 'bye', situations: ['bye'], userMood: 'neutral' });
    expect(notes.openLoop).toBeUndefined();
  });
});

describe('E3 — win-back after they go quiet', () => {
  async function chatQuietFor(days: number, proactiveDaysAgo: number[] = []) {
    const u = await createUser();
    const ch = await createCharacter();
    const conv = await prisma.conversation.create({ data: { userId: u.id, characterId: ch.id, title: 'winback' } });
    const now = Date.now();
    let seq = 1;
    await prisma.message.create({
      data: { conversationId: conv.id, senderType: 'USER', role: 'user', content: 'hi', status: 'SENT', sequenceNumber: seq++, createdAt: new Date(now - days * DAY) },
    });
    for (const d of [...proactiveDaysAgo].sort((a, b) => b - a)) {
      await prisma.message.create({
        data: {
          conversationId: conv.id,
          senderType: 'CHARACTER',
          role: 'assistant',
          content: 'hey!',
          status: 'COMPLETED',
          isProactive: true,
          sequenceNumber: seq++,
          createdAt: new Date(now - d * DAY),
        },
      });
    }
    // Noon in India, inside the daytime window.
    const noonIst = new Date(Date.UTC(2026, 11, 11, 6, 30));
    const shift = noonIst.getTime() - now;
    // Shift every message so "now" is noon IST with the same gaps.
    await prisma.$executeRawUnsafe(`UPDATE messages SET created_at = created_at + ($1 || ' milliseconds')::interval WHERE conversation_id = $2::uuid`, String(shift), conv.id);
    return kindTextFirstCheck({ userId: u.id, characterId: ch.id, conversationId: conv.id, timeZone: 'Asia/Kolkata', now: noonIst });
  }

  it('checks in once they have been quiet 3+ days', async () => {
    const r = await chatQuietFor(4);
    expect(r).toEqual({ ok: true, winBack: true });
  });

  it('waits a few days between check-ins and stops after three', async () => {
    expect((await chatQuietFor(6, [2])).ok).toBe(false);
    expect((await chatQuietFor(9, [5])).ok).toBe(true);
    expect((await chatQuietFor(20, [16, 11, 6])).ok).toBe(false);
  });

  it('never after a month', async () => {
    expect((await chatQuietFor(WIN_BACK.maxAwayDays + 1)).ok).toBe(false);
  });

  it('the message knows they have been away, without guilt', () => {
    const plan = planTextFirst(aanyaMehta, fresh(), Date.now(), 12, 5);
    expect(plan.moves).toMatch(/haven't talked to you for 5 days/);
    expect(plan.moves).toMatch(/Never guilt/);
  });
});

describe('E8 — mentors have examples for the moments that matter', () => {
  for (const slug of ['aditya-agarwal', 'jiya-singhal', 'shreya-mehta', 'raj-bansal']) {
    it(`${slug}: win, bored, fading, boundary and crisis`, () => {
      const pack = personaPackFor(slug)!;
      const tags = new Set(pack.examples.flatMap((e) => e.tags));
      for (const t of ['win', 'bored', 'fading', 'boundary', 'crisis'] as const) expect(tags, t).toContain(t);
      const crisis = pack.examples.find((e) => e.tags.includes('crisis'))!;
      expect(crisis.her.join(' ')).toContain('14416');
    });
  }
});
