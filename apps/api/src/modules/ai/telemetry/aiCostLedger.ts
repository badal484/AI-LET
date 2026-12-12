import { AsyncLocalStorage } from 'node:async_hooks';
import { prisma } from '../../../infrastructure/database/prisma.js';
import { logger } from '../../../config/logger.js';
import { Realtime } from '../../../infrastructure/realtime/realtime.js';
import { noteSpendUsd } from './spendGuard.js';

/**
 * The real cost of every Gemini call — the reply, rewrites, translations, profile and memory updates,
 * embeddings — written to ai_usage_events. Before this only the main reply was recorded, and with no
 * price for gemini-3.x, so it showed $0. `scripts/costReport.ts` turns it into cost per message and per user.
 */

export type AICostTask = 'chat' | 'profile' | 'memory' | 'embedding' | 'other';

interface AICostContext {
  userId?: string;
  characterId?: string;
  conversationId?: string;
  task: AICostTask;
  /** The chat turn being answered: every call is also added to its totals (chat_turn_metrics). */
  turn?: { addAICall(t: { input: number; cached: number; output: number; costUsd: number } | null): void };
}

const store = new AsyncLocalStorage<AICostContext>();

/** Everything awaited (or started) from here on is billed to this user/conversation/task. */
export function setAICostContext(ctx: AICostContext): void {
  store.enterWith(ctx);
}

/** Runs `fn` with a different task label (e.g. the background profile update), keeping the user. */
export function withAICostTask<T>(task: AICostTask, extra: Partial<AICostContext>, fn: () => Promise<T>): Promise<T> {
  return store.run({ ...store.getStore(), ...extra, task }, fn);
}

/**
 * USD per million tokens, paid tier, from https://aistudio.google.com/docs/pricing (read 11 Dec 2026).
 * Most specific first. Cached input bills at 10% of the input rate. Thinking tokens bill as output.
 * Gemini 3.6 / 3.8 Flash double on 1 Jan 2027.
 */
const FLASH_DOUBLES_AT = Date.UTC(2027, 0, 1);
const PRICES: Array<{ match: RegExp; input: number; output: number; from2027?: { input: number; output: number } }> = [
  { match: /embedding-2/, input: 0.2, output: 0 },
  { match: /embedding/, input: 0.15, output: 0 },
  { match: /2\.5-flash-lite/, input: 0.1, output: 0.4 },
  { match: /3\.1-flash-lite/, input: 0.25, output: 1.5 },
  { match: /flash-lite/, input: 0.3, output: 2.5 },
  { match: /3-flash-preview/, input: 0.5, output: 3 },
  { match: /flash/, input: 0.75, output: 3.75, from2027: { input: 1.5, output: 7.5 } },
  { match: /pro/, input: 2.5, output: 15 },
  // xAI Grok (https://docs.x.ai/docs/models — check before relying on it; these are the 2025 list prices).
  { match: /grok-4-fast/, input: 0.2, output: 0.5 },
  { match: /grok-3-mini/, input: 0.3, output: 0.5 },
  { match: /grok/, input: 3, output: 15 },
];
const CACHED_SHARE = 0.1;

export function geminiCostUsd(model: string, t: { input: number; cached: number; output: number }, at: number = Date.now()): number {
  const entry = PRICES.find((p) => p.match.test(model)) ?? PRICES.find((p) => p.match.source === 'flash')!;
  const price = entry.from2027 && at >= FLASH_DOUBLES_AT ? entry.from2027 : entry;
  const fresh = Math.max(0, t.input - t.cached);
  return (fresh * price.input + t.cached * price.input * CACHED_SHARE + t.output * price.output) / 1_000_000;
}

/** Gemini's usageMetadata → one ledger row. Never throws, never blocks the reply. */
export function recordGeminiCall(params: {
  model: string;
  usage: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number } | undefined;
  latencyMs: number;
  embedding?: boolean;
}): void {
  const ctx = store.getStore();
  const u = params.usage ?? {};
  const input = u.promptTokenCount ?? 0;
  const cached = u.cachedContentTokenCount ?? 0;
  const thoughts = u.thoughtsTokenCount ?? 0;
  const output = (u.candidatesTokenCount ?? 0) + thoughts;
  if (!input && !output) return;
  const cost = geminiCostUsd(params.model, { input, cached, output });
  noteSpendUsd(cost); // the daily spending cap sees it at once
  ctx?.turn?.addAICall({ input, cached, output, costUsd: cost });
  void prisma.aIUsageEvent
    .create({
      data: {
        requestId: `gemini_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        provider: 'google',
        model: params.model,
        task: params.embedding ? 'embedding' : (ctx?.task ?? 'other'),
        userId: ctx?.userId ?? null,
        characterId: ctx?.characterId ?? null,
        conversationId: ctx?.conversationId ?? null,
        inputTokens: input,
        outputTokens: output,
        cachedTokens: cached,
        totalTokens: input + output,
        estimatedCost: Number(cost.toFixed(8)),
        currency: 'USD',
        latencyMs: params.latencyMs,
        breakdown: { thoughtsTokens: thoughts, cachedTokens: cached },
      },
    })
    .catch((err: unknown) => logger.warn(`AI cost ledger write failed: ${err instanceof Error ? err.message : 'Unknown'}`));
  Realtime.activity(); // admin AI cost ticks up
}

/** A call that failed on every model (the user saw "can't reply right now"). Cost 0; shown in System. */
export function recordGeminiFailure(model: string, cause: string): void {
  const ctx = store.getStore();
  ctx?.turn?.addAICall(null);
  void prisma.aIUsageEvent
    .create({
      data: {
        requestId: `gemini_fail_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        provider: 'google',
        model,
        task: ctx?.task ?? 'other',
        userId: ctx?.userId ?? null,
        characterId: ctx?.characterId ?? null,
        conversationId: ctx?.conversationId ?? null,
        status: 'FAILED',
        breakdown: { cause: cause.slice(0, 300) },
      },
    })
    .catch(() => undefined);
}
