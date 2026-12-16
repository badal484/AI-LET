import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { prisma } from '../src/infrastructure/database/prisma.js';
import { redis } from '../src/infrastructure/redis/redis.js';
import { AIOrchestrator } from '../src/infrastructure/ai/AIOrchestrator.js';
import { MemoryEmbeddingService } from '../src/modules/memory/services/memoryEmbedding.service.js';

/**
 * Memory must not be lost quietly:
 *  - a failed embedding call (the adapter falls back to a 128-number mock vector) is not stored as if it
 *    were real, and the scheduled backfill gives the memory a real embedding later;
 *  - after-reply work (memories, profile, summary) that finds the inline waiting line full is kept in
 *    Redis and run later, not dropped.
 */

const userId = '7a1e0000-0000-4000-a000-00000000e001';
const realVector = () => Array.from({ length: 1536 }, (_, i) => Math.sin(i + 1) / 40);
const mockVector = () => Array.from({ length: 128 }, (_, i) => (i % 7) / 7);

async function seedMemory(content: string) {
  return prisma.memory.create({ data: { userId, content, status: 'ACTIVE' } });
}

describe('memory embeddings: failed calls are retried, not stored', () => {
  const savedKey = process.env['GEMINI_API_KEY'];

  beforeEach(async () => {
    await prisma.memoryEmbedding.deleteMany({ where: { memory: { userId } } });
    await prisma.memory.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.user.create({ data: { id: userId, email: 'mem-reliab@example.com', normalizedEmail: 'mem-reliab@example.com' } });
    process.env['GEMINI_API_KEY'] = 'test-placeholder'; // a provider is "configured"; every call below is mocked
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (savedKey === undefined) delete process.env['GEMINI_API_KEY'];
    else process.env['GEMINI_API_KEY'] = savedKey;
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it('does not store the mock vector a failed provider call returns', async () => {
    vi.spyOn(AIOrchestrator, 'generateEmbedding').mockResolvedValue({ embedding: mockVector(), usage: { totalTokens: 1 } });
    const m = await seedMemory('User is learning Python for a data job.');
    await MemoryEmbeddingService.saveMemoryEmbedding(m.id, m.content, 'google', 'gemini-embedding-001');
    expect(await prisma.memoryEmbedding.count({ where: { memoryId: m.id } })).toBe(0);
  });

  it('does not store the text fingerprint used when the provider call throws', async () => {
    vi.spyOn(AIOrchestrator, 'generateEmbedding').mockRejectedValue(new Error('quota'));
    const m = await seedMemory('User has an exam on Friday.');
    await MemoryEmbeddingService.saveMemoryEmbedding(m.id, m.content, 'google', 'gemini-embedding-001');
    expect(await prisma.memoryEmbedding.count({ where: { memoryId: m.id } })).toBe(0);
  });

  it('stores a real embedding', async () => {
    vi.spyOn(AIOrchestrator, 'generateEmbedding').mockResolvedValue({ embedding: realVector(), usage: { totalTokens: 1 } });
    const m = await seedMemory('User loves biryani.');
    await MemoryEmbeddingService.saveMemoryEmbedding(m.id, m.content, 'google', 'gemini-embedding-001');
    expect(await prisma.memoryEmbedding.count({ where: { memoryId: m.id, dimension: 1536 } })).toBe(1);
  });

  it('backfill replaces an old mock embedding with a real one, and waits while the provider still fails', async () => {
    const m = await seedMemory('User moved to Pune last month.');
    await prisma.memoryEmbedding.create({
      data: { memoryId: m.id, modelName: 'gemini-embedding-001', dimension: 128, embedding: mockVector() },
    });

    const spy = vi.spyOn(AIOrchestrator, 'generateEmbedding').mockResolvedValue({ embedding: mockVector(), usage: { totalTokens: 1 } });
    expect(await MemoryEmbeddingService.backfillMissingEmbeddings(10)).toBe(0);
    expect(await prisma.memoryEmbedding.count({ where: { memoryId: m.id, dimension: 1536 } })).toBe(0);

    spy.mockResolvedValue({ embedding: realVector(), usage: { totalTokens: 1 } });
    expect(await MemoryEmbeddingService.backfillMissingEmbeddings(10)).toBeGreaterThanOrEqual(1);
    const rows = await prisma.memoryEmbedding.findMany({ where: { memoryId: m.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.dimension).toBe(1536);

    // Nothing left to do for this memory.
    spy.mockClear();
    await MemoryEmbeddingService.backfillMissingEmbeddings(10);
    expect(spy.mock.calls.some(([, , text]) => text === m.content)).toBe(false);
  });
});

describe('after-reply work is deferred, not dropped, when the line is full', () => {
  const job = (n: number) => ({
    userId,
    characterId: 'c',
    conversationId: `conv-${n}`,
    userMessage: 'hi',
    assistantMessage: 'hello',
    sourceMessageId: `s-${n}`,
    replyMessageId: `r-${n}`,
    characterName: 'Riya',
    characterRole: 'friend',
  });

  afterEach(() => {
    vi.doUnmock('../src/modules/ai/telemetry/spendGuard.js');
    vi.resetModules();
    delete process.env['AFTER_REPLY_CONCURRENCY'];
    delete process.env['AFTER_REPLY_MAX_WAITING'];
  });

  it('keeps the overflowing job in Redis and runs it once there is room', { timeout: 30_000 }, async () => {
    vi.resetModules();
    process.env['AFTER_REPLY_CONCURRENCY'] = '1';
    process.env['AFTER_REPLY_MAX_WAITING'] = '0';
    let release!: (v: boolean) => void;
    const firstCall = new Promise<boolean>((r) => (release = r));
    const spendCapReached = vi.fn().mockReturnValueOnce(firstCall).mockResolvedValue(true); // cap reached → run ends at once
    vi.doMock('../src/modules/ai/telemetry/spendGuard.js', () => ({ spendCapReached }));

    const mod = await import('../src/modules/conversations/services/afterReply.service.js');
    await redis.del(mod.AFTER_REPLY_OVERFLOW_KEY, 'worker:alive');

    mod.scheduleAfterReply(job(1)); // takes the only slot (held open by firstCall)
    await vi.waitFor(() => expect(spendCapReached).toHaveBeenCalledTimes(1));
    mod.scheduleAfterReply(job(2)); // line full
    await vi.waitFor(async () => expect(await redis.llen(mod.AFTER_REPLY_OVERFLOW_KEY)).toBe(1));
    expect(JSON.parse((await redis.lindex(mod.AFTER_REPLY_OVERFLOW_KEY, 0))!).replyMessageId).toBe('r-2');

    // No room yet: nothing is taken off the list.
    expect(await mod.drainAfterReplyOverflow()).toBe(0);
    expect(await redis.llen(mod.AFTER_REPLY_OVERFLOW_KEY)).toBe(1);

    release(true);
    await vi.waitFor(() => expect(mod.afterReplyInlineStats().running).toBe(0));
    expect(await mod.drainAfterReplyOverflow()).toBe(1);
    expect(spendCapReached).toHaveBeenCalledTimes(2); // the deferred job ran
    expect(await redis.llen(mod.AFTER_REPLY_OVERFLOW_KEY)).toBe(0);
  });
});
