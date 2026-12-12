import { randomUUID } from 'node:crypto';
import { localDay } from '../../shared/region.js';
import { getSetting } from '../console/appSettings.js';
import { prisma } from '../../infrastructure/database/prisma.js';
import { redis, incrWithTtl } from '../../infrastructure/redis/redis.js';
import { logger } from '../../config/logger.js';
import { CreditWalletService } from './credits/CreditWalletService.js';
import { emailReachesUsers } from '../../infrastructure/email/email.js';

/**
 * How many messages a user may send today. Without Premium: limits.freeDaily (default 0 — no free plan; the
 * paywall offers the ₹1 first day). Premium (₹1 first day included):
 * PREMIUM_DAILY_MESSAGES (150, fair use). Past the limit, one message-pack credit per message.
 * Off until BILLING_ENFORCE_LIMITS=true (turn on together with payments at launch).
 *
 * Abuse guards that apply even while limits are off (audit H-1), so free use is never unlimited:
 *  - limits.openDaily per account per day (default 150) while limits are off;
 *  - limits.unverifiedDaily (default 30) until the email is verified — only when email sending is set up,
 *    so nobody is asked to verify an email that can't arrive. Premium accounts aren't held to it.
 */

export interface AllowanceResult {
  allowed: boolean;
  premium: boolean;
  used: number;
  limit: number;
  credits?: number;
  /**
   * Why it was blocked: 'free_limit' → offer the trial; 'fair_use' → offer a message pack;
   * 'verify_email' → verify the email to keep going; 'daily_cap' → today's cap while limits are off.
   */
  reason?: 'free_limit' | 'fair_use' | 'verify_email' | 'daily_cap';
  resetsAt: string;
  /** What this message used, so it can be given back if no reply comes (blocked by safety): the day's count, coins. */
  charge?: { day: string; counted: boolean; coins: number };
}

// From the admin console's settings (env values are the defaults).
const limits = async () => ({ free: await getSetting('limits.freeDaily'), premium: await getSetting('limits.premiumDaily') });

export const limitsEnforced = async (): Promise<boolean> => {
  if (process.env['BILLING_ENFORCE_LIMITS'] !== undefined) {
    return process.env['BILLING_ENFORCE_LIMITS'] !== 'false';
  }
  const setting = await getSetting('limits.enforce');
  return setting !== false;
};

/** The next midnight in Indian Standard Time (when the calendar day ends at 12:00 AM). */
export function nextMidnightIst(now = new Date()): Date {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const nextMidnightUtc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - 330 * 60_000;
  return new Date(nextMidnightUtc);
}

/** Timezones read per message are kept for 10 minutes (the app updates it when the phone's timezone changes). */
const tzCache = new Map<string, { tz: string | null; at: number }>();
async function userTimezone(userId: string): Promise<string | null> {
  const hit = tzCache.get(userId);
  if (hit && Date.now() - hit.at < 600_000) return hit.tz;
  const p = await prisma.userProfile.findUnique({ where: { userId }, select: { timezone: true } }).catch(() => null);
  if (tzCache.size > 50_000) tzCache.clear();
  tzCache.set(userId, { tz: p?.timezone ?? null, at: Date.now() });
  return p?.timezone ?? null;
}

/** The user's day: midnight in their own timezone (India and unknown: midnight IST, as before). */
async function userDay(userId: string): Promise<{ key: string; resetsAt: Date }> {
  return localDay(await userTimezone(userId).catch(() => null));
}

/** What one message past the daily limit costs (owner's decision, 19 Oct 2026: 2 coins ≈ ₹0.65 earned, above AI cost). */
export const COINS_PER_EXTRA_MESSAGE = 2;

/** Trial, active, grace period, or cancelled-but-paid-up. */
export async function hasPremium(userId: string): Promise<boolean> {
  const sub = await prisma.billingSubscription.findFirst({
    where: {
      userId,
      currentPeriodEnd: { gt: new Date() },
      status: { in: ['TRIALING', 'ACTIVE', 'GRACE_PERIOD', 'CANCELLED'] },
      plan: { code: { not: 'FREE' } },
    },
    select: { id: true },
  });
  return Boolean(sub);
}

/** True when this account hasn't verified its email and verification emails can actually be sent. */
async function needsVerification(userId: string): Promise<boolean> {
  // Only when verification emails can actually reach people (not Resend's test sender, which only mails the owner).
  if (!emailReachesUsers()) return false;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true } });
  return Boolean(user && !user.emailVerifiedAt);
}

/** Counts one message (call once per message they send). On an unexpected error it lets the message through (the daily AI spending cap is the backstop). */
export async function useMessage(userId: string, _text?: string): Promise<AllowanceResult> {
  const { key, resetsAt } = await userDay(userId);
  const base = { resetsAt: resetsAt.toISOString() };
  try {
    const premium = await hasPremium(userId);
    const lim = await limits();
    const enforced = await limitsEnforced();

    // The limit that applies today, and which rule set it (for the message the app shows).
    let limit = enforced ? (premium ? lim.premium : lim.free) : Number(await getSetting('limits.openDaily')) || Infinity;
    let rule: 'plan' | 'open' | 'verify' = enforced ? 'plan' : 'open';
    const unverifiedCap = Number(await getSetting('limits.unverifiedDaily'));
    if (!premium && unverifiedCap > 0 && unverifiedCap < limit && (await needsVerification(userId))) {
      limit = unverifiedCap;
      rule = 'verify';
    }
    if (limit === Infinity) return { allowed: true, premium, used: 0, limit: 0, ...base };

    const counterKey = `msgs:${userId}:${key}`;
    const used = await incrWithTtl(counterKey, 2 * 86_400);
    if (used <= limit) return { allowed: true, premium, used, limit, ...base, charge: { day: key, counted: true, coins: 0 } };

    // Over today's plan limit with payments on: coins pay for one more message (COINS_PER_EXTRA_MESSAGE each).
    if (rule === 'plan') {
      const wallet = await CreditWalletService.getWalletSummary(userId).catch(() => null);
      const credits = wallet?.availableBalance ?? 0;
      if (credits >= COINS_PER_EXTRA_MESSAGE) {
        await CreditWalletService.consumeCredits({
          userId,
          amount: COINS_PER_EXTRA_MESSAGE,
          // One key per message (not per count: a message given back would let the next one reuse it for free).
          idempotencyKey: `msg_${userId}_${key}_${randomUUID()}`,
          description: 'Extra message (message pack)',
          referenceType: 'MESSAGE',
        });
        return {
          allowed: true,
          premium,
          used,
          limit,
          credits: credits - COINS_PER_EXTRA_MESSAGE,
          ...base,
          charge: { day: key, counted: true, coins: COINS_PER_EXTRA_MESSAGE },
        };
      }
    }
    await redis.decr(counterKey); // a blocked message doesn't use up tomorrow's room
    const reason = rule === 'verify' ? 'verify_email' : rule === 'open' ? 'daily_cap' : premium ? 'fair_use' : 'free_limit';
    return { allowed: false, premium, used: limit, limit, credits: 0, reason, ...base };
  } catch (err) {
    logger.warn(`Message allowance check failed (allowing): ${err instanceof Error ? err.message : 'Unknown'}`);
    return { allowed: true, premium: false, used: 0, limit: (await limits().catch(() => ({ free: 0 }))).free, ...base };
  }
}

/**
 * Gives back what a message used when it got no reply because safety blocked it (or sent crisis support instead):
 * the day's count, and any coins it cost. Never throws.
 */
export async function giveBackMessage(userId: string, allowance: AllowanceResult | null | undefined): Promise<void> {
  const charge = allowance?.charge;
  if (!charge) return;
  try {
    if (charge.counted) await redis.decr(`msgs:${userId}:${charge.day}`);
    if (charge.coins > 0) {
      await CreditWalletService.grantCredits({
        userId,
        amount: charge.coins,
        type: 'ADJUSTMENT',
        idempotencyKey: `msg_back_${userId}_${randomUUID()}`,
        description: 'Message not sent — coins back',
        referenceType: 'MESSAGE',
      });
    }
  } catch (err) {
    logger.warn(`Giving back a message failed: ${err instanceof Error ? err.message : 'Unknown'}`);
  }
}

/** For the app: today's numbers without counting anything. */
export async function allowanceStatus(userId: string): Promise<Omit<AllowanceResult, 'allowed' | 'reason'> & { enforced: boolean }> {
  const { key, resetsAt } = await userDay(userId);
  const premium = await hasPremium(userId);
  const used = Number((await redis.get(`msgs:${userId}:${key}`).catch(() => null)) ?? 0);
  const wallet = await CreditWalletService.getWalletSummary(userId).catch(() => null);
  return {
    premium,
    used,
    limit: premium ? (await limits()).premium : (await limits()).free,
    credits: wallet?.availableBalance ?? 0,
    resetsAt: resetsAt.toISOString(),
    enforced: await limitsEnforced(),
  };
}
