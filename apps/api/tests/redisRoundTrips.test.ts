import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { redis, incrWithTtl, expireIfEquals, delIfEquals } from '../src/infrastructure/redis/redis.js';
import { ConversationLockManager } from '../src/modules/conversations/services/conversationLock.service.js';
import { loadLifeState, saveLifeState } from '../src/modules/conversations/human/lifeState.js';

const k = () => `test:rt:${crypto.randomUUID()}`;

describe('one-round-trip Redis helpers (chat path latency)', () => {
  it('incrWithTtl counts and sets the expiry only when the key is new', async () => {
    const key = k();
    expect(await incrWithTtl(key, 100)).toBe(1);
    expect(await redis.ttl(key)).toBeGreaterThan(90);
    await redis.expire(key, 500);
    expect(await incrWithTtl(key, 100)).toBe(2);
    expect(await redis.ttl(key)).toBeGreaterThan(400); // not reset by later increments
    await redis.del(key);
  });

  it('expireIfEquals and delIfEquals act only for the holder of the value', async () => {
    const key = k();
    await redis.set(key, 'mine', 'EX', 10);
    expect(await expireIfEquals(key, 'theirs', 100)).toBe(false);
    expect(await redis.ttl(key)).toBeLessThanOrEqual(10);
    expect(await expireIfEquals(key, 'mine', 100)).toBe(true);
    expect(await redis.ttl(key)).toBeGreaterThan(90);
    expect(await delIfEquals(key, 'theirs')).toBe(false);
    expect(await redis.get(key)).toBe('mine');
    expect(await delIfEquals(key, 'mine')).toBe(true);
    expect(await redis.get(key)).toBeNull();
  });

  it('the conversation lock is released and extended only by its holder', async () => {
    const conv = crypto.randomUUID();
    const token = await ConversationLockManager.acquireLock(conv, 'a');
    expect(token).toBeTruthy();
    expect(await ConversationLockManager.acquireLock(conv, 'b')).toBeNull();
    await ConversationLockManager.releaseLock(conv, 'someone-else');
    expect(await ConversationLockManager.isLocked(conv)).toBe(true);
    await ConversationLockManager.releaseLock(conv, token!);
    expect(await ConversationLockManager.isLocked(conv)).toBe(false);
  });

  it('loads her life and her new story chapters together', async () => {
    const userId = crypto.randomUUID();
    const characterId = crypto.randomUUID();
    const fresh = await loadLifeState(userId, characterId);
    expect(fresh.storyExtra).toEqual([]);
    await saveLifeState(userId, characterId, { ...fresh, nickname: 'Sam' });
    await redis.set(`human:story:${userId}:${characterId}`, JSON.stringify(['a new chapter of her life']));
    const loaded = await loadLifeState(userId, characterId);
    expect(loaded.nickname).toBe('Sam');
    expect(loaded.storyExtra).toEqual(['a new chapter of her life']);
    await redis.del(`human:story:${userId}:${characterId}`, `human:life:${userId}:${characterId}`);
  });
});
