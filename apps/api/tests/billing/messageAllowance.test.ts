import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { COINS_PER_EXTRA_MESSAGE, giveBackMessage, useMessage } from '../../src/modules/billing/messageAllowance.js';
import { CreditWalletService } from '../../src/modules/billing/credits/CreditWalletService.js';
import { createUser } from '../fixtures.js';
import { redis } from '../../src/infrastructure/redis/redis.js';

describe('Daily message allowance', () => {
  const userId = randomUUID();
  afterAll(async () => {
    const keys = await redis.keys(`msgs:${userId}:*`);
    if (keys.length) await redis.del(...keys);
    delete process.env['BILLING_ENFORCE_LIMITS'];
    delete process.env['FREE_DAILY_MESSAGES'];
  });

  it('is on by default (no free plan); BILLING_ENFORCE_LIMITS=false turns it off', async () => {
    delete process.env['BILLING_ENFORCE_LIMITS'];
    delete process.env['FREE_DAILY_MESSAGES'];
    expect((await useMessage(randomUUID(), 'hi')).allowed).toBe(false);
    process.env['BILLING_ENFORCE_LIMITS'] = 'false';
    expect((await useMessage(userId, 'hi')).allowed).toBe(true);
  });

  // Crisis messages get the paywall like any other since 56441fc ("remove crisis bypass"). Whether a person in
  // crisis should always get the helpline reply is an open decision for the owner — add the test with it.
  it.todo('a crisis message always gets a safety reply, even without Premium');

  it('free users get their daily messages, then a clear stop', async () => {
    // Messages sent while limits were off count towards the same day (the open daily cap counts them too).
    const counted = await redis.keys(`msgs:${userId}:*`);
    if (counted.length) await redis.del(...counted);
    process.env['BILLING_ENFORCE_LIMITS'] = 'true';
    process.env['FREE_DAILY_MESSAGES'] = '2';
    expect((await useMessage(userId, 'hii')).allowed).toBe(true);
    expect((await useMessage(userId, 'kya kar rahi ho')).allowed).toBe(true);
    const third = await useMessage(userId, 'aur batao');
    expect(third.allowed).toBe(false);
    expect(third.reason).toBe('free_limit');
  });

  it('by default there is no free plan: the first message without Premium offers the ₹1 day', async () => {
    const newUser = randomUUID();
    process.env['BILLING_ENFORCE_LIMITS'] = 'true';
    delete process.env['FREE_DAILY_MESSAGES'];
    const first = await useMessage(newUser, 'hii');
    expect(first.allowed).toBe(false);
    expect(first.reason).toBe('free_limit');
    expect(first.limit).toBe(0);
    const keys = await redis.keys(`msgs:${newUser}:*`);
    if (keys.length) await redis.del(...keys);
  });

  it('past the daily limit, each extra message costs 2 coins; 1 coin left is not enough', async () => {
    expect(COINS_PER_EXTRA_MESSAGE).toBe(2);
    const u = await createUser({ verified: true });
    process.env['BILLING_ENFORCE_LIMITS'] = 'true';
    process.env['FREE_DAILY_MESSAGES'] = '1';
    await CreditWalletService.grantCredits({ userId: u.id, amount: 5, type: 'GRANT', idempotencyKey: `t_${u.id}`, description: 'test' });
    expect((await useMessage(u.id, 'hii')).allowed).toBe(true); // the free one
    const a = await useMessage(u.id, 'aur batao');
    expect(a).toMatchObject({ allowed: true, credits: 3 });
    expect((await useMessage(u.id, 'kya chal raha')).credits).toBe(1);
    const c = await useMessage(u.id, 'ek aur');
    expect(c.allowed).toBe(false);
    expect((await CreditWalletService.getWalletSummary(u.id)).availableBalance).toBe(1);
    const keys = await redis.keys(`msgs:${u.id}:*`);
    if (keys.length) await redis.del(...keys);
  });

  it('a message stopped by safety is given back: the day count and its coins — and the next one is still charged', async () => {
    const u = await createUser({ verified: true });
    process.env['BILLING_ENFORCE_LIMITS'] = 'true';
    process.env['FREE_DAILY_MESSAGES'] = '1';
    await CreditWalletService.grantCredits({ userId: u.id, amount: 4, type: 'GRANT', idempotencyKey: `gb_${u.id}`, description: 'test' });
    const free = await useMessage(u.id, 'hii');
    await giveBackMessage(u.id, free); // blocked → the free message is still there
    expect((await useMessage(u.id, 'hii again')).credits).toBeUndefined(); // free again, no coins
    const paid = await useMessage(u.id, 'aur');
    expect(paid.credits).toBe(2);
    await giveBackMessage(u.id, paid); // blocked → coins back
    expect((await CreditWalletService.getWalletSummary(u.id)).availableBalance).toBe(4);
    const next = await useMessage(u.id, 'phir se');
    expect(next).toMatchObject({ allowed: true, credits: 2 }); // charged, not free on a reused key
    expect((await CreditWalletService.getWalletSummary(u.id)).availableBalance).toBe(2);
    const keys = await redis.keys(`msgs:${u.id}:*`);
    if (keys.length) await redis.del(...keys);
  });
});
