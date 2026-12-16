import type { PrismaClient } from '@prisma/client';

/**
 * There is no free plan (limits.freeDaily = 0): an eval user needs a Premium subscription to chat at all,
 * or every reply is "limit reached". A MOCK-provider subscription for 7 days, local/test databases only.
 */
export async function grantEvalPremium(p: PrismaClient, userId: string): Promise<void> {
  const plan = await p.billingPlan.findFirst({ where: { code: 'PREMIUM' }, select: { id: true } });
  if (!plan) throw new Error('no PREMIUM billing plan in this database (run scripts/billing/setupPlayPlans.ts --apply)');
  const now = Date.now();
  await p.billingSubscription.create({
    data: { userId, planId: plan.id, status: 'ACTIVE', provider: 'MOCK', currentPeriodStart: new Date(now), currentPeriodEnd: new Date(now + 7 * 86_400_000) },
  });
}
