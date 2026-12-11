import { prisma } from '../../../infrastructure/database/prisma.js';
import type { PersonaPack } from './personaPack.types.js';
import { buildHumanPrompt, pickLifeDetail, type BondStage, type ReplyPlan } from './compactPrompt.js';
import { takeStoryBeat, extendStoryInBackground } from './story.js';
import { addDatedThreads, loadLifeState, rememberTold, restoreTaskThread, saveLifeState, type LifeState } from './lifeState.js';
import { formatProfile, formatProgress, localToday, openTask, takeDueEvents, UserProfileService } from '../../memory/services/userProfile.service.js';

/**
 * Texting first — kindly. A friend who texts "interview kaisa gaya?" feels caring; one who
 * double-texts at midnight or guilt-trips feels needy. So, on top of the general proactive rules:
 *   - only in the daytime (9:00–21:00 their time),
 *   - at most twice a day,
 *   - only if they chatted in the last 3 days (and not in the last 3 hours),
 *   - never again until they've replied to her last text-first message —
 *   - except when they've been away 3+ days: a friend who hasn't heard from you checks in once more, then again,
 *     at most WIN_BACK.max times in all, WIN_BACK.gapDays apart, and never after WIN_BACK.maxAwayDays
 *     (design E3; the round's own backoff for ignored messages still applies on top).
 */
export const TEXT_FIRST = { startHour: 9, endHour: 21, maxPerDay: 2, activeWithinHours: 72, quietAfterChatHours: 3 };
export const WIN_BACK = { max: 3, gapDays: 4, maxAwayDays: 30 };

function localHour(timeZone: string | null | undefined, now: Date): number {
  try {
    return Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: timeZone || 'Asia/Kolkata' }).format(now));
  } catch {
    return now.getHours();
  }
}

export async function kindTextFirstCheck(params: {
  userId: string;
  characterId: string;
  conversationId: string;
  timeZone?: string | null;
  now?: Date;
  /** A birthday today or a big event to ask about: worth texting even if they've been away a while. */
  bigDay?: boolean;
}): Promise<{ ok: true; winBack?: boolean } | { ok: false; reason: string }> {
  const now = params.now ?? new Date();
  const hour = localHour(params.timeZone, now);
  if (hour < TEXT_FIRST.startHour || hour >= TEXT_FIRST.endHour) return { ok: false, reason: `Not texting first at ${hour}:00 their time (daytime only).` };

  const [lastUser, lastMessage, sentToday] = await Promise.all([
    prisma.message.findFirst({ where: { conversationId: params.conversationId, role: 'user' }, orderBy: { sequenceNumber: 'desc' }, select: { createdAt: true } }),
    prisma.message.findFirst({ where: { conversationId: params.conversationId }, orderBy: { sequenceNumber: 'desc' }, select: { role: true, isProactive: true, createdAt: true } }),
    prisma.message.count({
      where: { conversationId: params.conversationId, isProactive: true, createdAt: { gte: new Date(now.getTime() - 24 * 3_600_000) } },
    }),
  ]);
  if (!lastUser) return { ok: false, reason: 'They have never chatted — no texting first.' };
  const hoursSince = (now.getTime() - lastUser.createdAt.getTime()) / 3_600_000;
  if (hoursSince > WIN_BACK.maxAwayDays * 24) return { ok: false, reason: `No chat in the last ${WIN_BACK.maxAwayDays} days — not chasing them.` };
  if (hoursSince > TEXT_FIRST.activeWithinHours && !params.bigDay) {
    // Away 3+ days: a caring check-in, a few times at most, days apart — never a stream of messages.
    const winBacks = await prisma.message.count({
      where: { conversationId: params.conversationId, isProactive: true, createdAt: { gt: lastUser.createdAt } },
    });
    if (winBacks >= WIN_BACK.max) return { ok: false, reason: `Already checked in ${WIN_BACK.max} times since they went quiet — waiting for them.` };
    if (lastMessage?.role === 'assistant' && lastMessage.isProactive && now.getTime() - lastMessage.createdAt.getTime() < WIN_BACK.gapDays * 24 * 3_600_000)
      return { ok: false, reason: `Her last check-in was under ${WIN_BACK.gapDays} days ago.` };
    if (sentToday >= 1) return { ok: false, reason: 'Already checked in today.' };
    return { ok: true, winBack: true };
  }
  if (hoursSince < TEXT_FIRST.quietAfterChatHours) return { ok: false, reason: 'They chatted recently — no need to text first.' };
  if (lastMessage?.role === 'assistant' && lastMessage.isProactive) return { ok: false, reason: 'Her last text-first message is still unanswered — never double-text.' };
  if (sentToday >= TEXT_FIRST.maxPerDay) return { ok: false, reason: 'Already texted first twice today.' };
  return { ok: true };
}

/** What she opens with: a follow-up on their life first, then her own news, then an everyday moment. */
export function planTextFirst(pack: PersonaPack, life: LifeState, now = Date.now(), hour?: number, awayDays = 0): ReplyPlan {
  const plan: ReplyPlan = {
    moves:
      awayDays >= 3
        ? `they haven't talked to you for ${Math.floor(awayDays)} days. Text them like a friend who thought of them — light and warm, with one easy reason to reply (the thing below). Never guilt: no "kahan gayab ho", "bhool gaye", "you forgot me", no "why didn't you reply", no pressure`
        : 'you are texting them first, out of the blue, like a friend who thought of them. Light and warm. No guilt, no "you forgot me", no pressure to reply',
    texts: '1 or 2',
    ask: true,
  };
  const due = life.threads.find((t) => !t.askedAt && now >= t.dueAt);
  if (due) {
    due.askedAt = now;
    plan.followUp = due;
    return plan;
  }
  const beat = life.day.storyShared ? undefined : takeStoryBeat(pack, life, now);
  if (beat) {
    life.day.storyShared = true;
    plan.storyBeat = beat;
    return plan;
  }
  plan.detail = pickLifeDetail({ workMoments: pack.workMoments, lifeDetails: pack.lifeDetails }, ['casual'], [], life.day.told, hour);
  return plan;
}

export async function buildTextFirstPrompt(params: {
  pack: PersonaPack;
  userId: string;
  characterId: string;
  userName: string;
  timeZone?: string | null;
  memoriesText: string;
  relationshipText: string;
  stage?: BondStage | null;
}): Promise<{ systemPrompt: string; commit: () => Promise<void> }> {
  const life = await loadLifeState(params.userId, params.characterId, params.timeZone);
  extendStoryInBackground({ userId: params.userId, characterId: params.characterId, pack: params.pack, state: life });
  const profile = await UserProfileService.load(params.userId, params.characterId);
  const lastUser = await prisma.message.findFirst({
    where: { role: 'user', conversation: { userId: params.userId, characterId: params.characterId } },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  const awayDays = lastUser ? (Date.now() - lastUser.createdAt.getTime()) / 86_400_000 : 0;
  const today = localToday(params.timeZone).date;
  const dueEvents = takeDueEvents(profile, today);
  if (dueEvents.due.length) addDatedThreads(life, dueEvents.due);
  if (params.pack.mentor) restoreTaskThread(life, openTask(profile));
  const plan = planTextFirst(params.pack, life, Date.now(), localHour(params.pack.home?.timeZone ?? params.timeZone, new Date()), awayDays);
  const systemPrompt = buildHumanPrompt({
    pack: params.pack,
    userName: params.userName,
    memoriesText: params.memoriesText,
    relationshipText: params.relationshipText,
    moment: {
      mood: 'calm',
      description: awayDays >= 3 ? `They have not texted for ${Math.floor(awayDays)} days. You thought of them.` : 'They have not texted for a few hours. You thought of them.',
    },
    situations: ['casual'],
    plan,
    stage: params.stage,
    continuityLines: life.day.told.length ? [`Earlier today you already told them: ${life.day.told.join('; ')}.`] : [],
    profileText: formatProfile(profile, today),
    progressText: formatProgress(profile, today),
  });
  return {
    systemPrompt,
    // Called only after the message is really sent.
    commit: async () => {
      rememberTold(life, plan.storyBeat ?? plan.detail);
      await saveLifeState(params.userId, params.characterId, life);
      const askedTask = plan.followUp?.kind === 'task';
      if (dueEvents.changed || askedTask)
        await UserProfileService.mutate(params.userId, params.characterId, (p) => {
          for (const e of p.events) e.handledAt = profile.events.find((x) => x.what === e.what && x.date === e.date)?.handledAt ?? e.handledAt;
          const open = openTask(p);
          if (askedTask && open && !open.asked) open.asked = today;
        });
    },
  };
}
