import crypto from 'crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/infrastructure/database/prisma.js';
import { createCharacter, createUser } from '../fixtures.js';
import { TurnMetrics } from '../../src/modules/conversations/services/turnMetrics.js';
import {
  geminiCostUsd,
  recordGeminiCall,
  recordGeminiFailure,
  setAICostContext,
} from '../../src/modules/ai/telemetry/aiCostLedger.js';

const app = createApp();

describe('chat turn metrics (Phase 0)', () => {
  it('times stages back to back and measures the wait from the user’s message to the first bubble', async () => {
    const userMessageAt = new Date(Date.now() - 1500);
    const m = new TurnMetrics(
      { conversationId: crypto.randomUUID(), characterId: crypto.randomUUID() },
      userMessageAt,
      2,
      120,
    );
    m.addStage('burstWait', 800);
    await new Promise(r => setTimeout(r, 20));
    m.mark('context');
    m.firstBubble();
    const row = m.toRow('replied');
    expect(row.stages['burstWait']).toBe(800);
    expect(row.stages['context']).toBeGreaterThanOrEqual(15);
    expect(row.gateMs).toBe(120);
    expect(row.pendingCount).toBe(2);
    expect(row.userWaitMs).toBeGreaterThanOrEqual(1500);
    expect(row.firstBubbleMs).toBeGreaterThanOrEqual(15);
  });

  it('adds every Gemini call made during the turn (and failures) to the turn totals', async () => {
    const m = new TurnMetrics(
      { conversationId: crypto.randomUUID(), characterId: crypto.randomUUID() },
      null,
      1,
    );
    await (async () => {
      setAICostContext({ task: 'chat', turn: m });
      recordGeminiCall({
        model: 'gemini-3.5-flash-lite',
        usage: { promptTokenCount: 6000, cachedContentTokenCount: 4000, candidatesTokenCount: 50 },
        latencyMs: 900,
      });
      recordGeminiCall({
        model: 'gemini-embedding-001',
        usage: { promptTokenCount: 12 },
        latencyMs: 80,
        embedding: true,
      });
      recordGeminiFailure('gemini-3.6-flash', 'quota');
    })();
    expect(m.ai.calls).toBe(2);
    expect(m.ai.failedCalls).toBe(1);
    expect(m.ai.input).toBe(6012);
    expect(m.ai.cached).toBe(4000);
    expect(m.ai.costUsd).toBeCloseTo(
      geminiCostUsd('gemini-3.5-flash-lite', { input: 6000, cached: 4000, output: 50 }) +
        geminiCostUsd('gemini-embedding-001', { input: 12, cached: 0, output: 0 }),
      10,
    );
  });

  it('prices cached input at 10% and Flash at double from 1 Jan 2027', () => {
    const dec = Date.UTC(2026, 11, 15);
    const jan = Date.UTC(2027, 0, 2);
    expect(
      geminiCostUsd('gemini-3.6-flash', { input: 1_000_000, cached: 0, output: 0 }, dec),
    ).toBeCloseTo(0.75);
    expect(
      geminiCostUsd('gemini-3.6-flash', { input: 1_000_000, cached: 0, output: 0 }, jan),
    ).toBeCloseTo(1.5);
    expect(
      geminiCostUsd(
        'gemini-3.5-flash-lite',
        { input: 1_000_000, cached: 1_000_000, output: 0 },
        jan,
      ),
    ).toBeCloseTo(0.03);
    expect(
      geminiCostUsd('gemini-3.1-flash-lite', { input: 0, cached: 0, output: 1_000_000 }),
    ).toBeCloseTo(1.5);
    expect(
      geminiCostUsd('gemini-2.5-flash-lite', { input: 1_000_000, cached: 0, output: 0 }),
    ).toBeCloseTo(0.1);
  });

  it('a real chat turn writes one row with its stages, outcome and first-bubble time', async () => {
    const before = process.env['BILLING_ENFORCE_LIMITS'];
    process.env['BILLING_ENFORCE_LIMITS'] = 'false'; // daily message limits are not what this test is about
    try {
      await realTurn();
    } finally {
      if (before === undefined) delete process.env['BILLING_ENFORCE_LIMITS'];
      else process.env['BILLING_ENFORCE_LIMITS'] = before;
    }
  });
});

async function realTurn() {
  const u = await createUser();
  const ch = await createCharacter();
  const version = await prisma.characterVersion.create({
    data: {
      characterId: ch.id,
      versionNumber: 1,
      status: 'PUBLISHED',
      identityData: { name: ch.name, role: 'Astronomer', personalitySummary: 'Warm' },
      personalityData: { traits: { warmth: 90 } },
      communicationData: { pacing: 'thoughtful' },
      languageData: { primaryLanguage: 'en' },
      behaviorRulesData: [],
      knowledgeData: [],
      relationshipConfigData: {},
      memoryConfigData: { memoryEnabled: false },
      proactivityConfigData: { enabled: false },
      safetyConfigData: { ageSuitability: 'ALL_AGES' },
      aiConfigData: { preferredModelClass: 'fast', temperature: 0.7, maxOutputTokens: 300 },
      changeSummary: 'test',
    },
  });
  await prisma.character.update({
    where: { id: ch.id },
    data: { currentPublishedVersionId: version.id },
  });
  const conv = await prisma.conversation.create({
    data: { userId: u.id, characterId: ch.id, characterVersionId: version.id, title: 'metrics' },
  });

  const res = await request(app)
    .post(`/api/v1/conversations/${conv.id}/messages`)
    .set('Authorization', `Bearer ${u.token}`)
    .send({ content: 'hello, how was your day?', clientRequestId: crypto.randomUUID() });
  expect(res.text).toContain('message.bubble');

  // The row is written without blocking the reply.
  let rows: Awaited<ReturnType<typeof prisma.chatTurnMetric.findMany>> = [];
  for (let i = 0; i < 20 && rows.length === 0; i++) {
    rows = await prisma.chatTurnMetric.findMany({ where: { conversationId: conv.id } });
    if (!rows.length) await new Promise(r => setTimeout(r, 50));
  }
  expect(rows).toHaveLength(1);
  const row = rows[0]!;
  expect(row.outcome).toBe('replied');
  expect(row.characterId).toBe(ch.id);
  expect(row.attempts).toBe(1);
  expect(row.bubbles).toBeGreaterThanOrEqual(1);
  expect(row.gateMs).not.toBeNull();
  expect(row.userWaitMs).not.toBeNull();
  expect(row.firstBubbleMs).not.toBeNull();
  const stages = row.stages as Record<string, number>;
  for (const stage of [
    'burstWait',
    'context',
    'prepare',
    'generate',
    'finalize',
    'typingDelay',
    'firstBubbleSave',
    'deliver',
    'finish',
  ]) {
    expect(stages, stage).toHaveProperty(stage);
  }
}
