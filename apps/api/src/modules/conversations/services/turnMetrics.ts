import { prisma } from '../../../infrastructure/database/prisma.js';
import { logger } from '../../../config/logger.js';

/**
 * Where one chat turn's time and AI money went (Phase 0 of docs/ARCHITECTURE_REVIEW_2026-12.md).
 *
 * A turn = one reply to a burst of user messages. Stages are timed back to back with `mark(stage)`; every Gemini
 * call made while the turn runs (reply, rewrites, fixes, embeddings) is added by the cost ledger through `ai`.
 * `finish()` writes one row to chat_turn_metrics and logs one line. No message text and no user id is kept.
 * Never throws and never delays the reply.
 */
export type TurnOutcome = 'replied' | 'no_reply' | 'failed' | 'aborted';

export interface TurnAIUsage {
  calls: number;
  failedCalls: number;
  input: number;
  cached: number;
  output: number;
  costUsd: number;
}

export class TurnMetrics {
  private readonly startedAt = Date.now();
  private lastMark = this.startedAt;
  private finished = false;
  private readonly stages: Record<string, number> = {};
  private firstBubbleAt: number | null = null;

  readonly ai: TurnAIUsage = { calls: 0, failedCalls: 0, input: 0, cached: 0, output: 0, costUsd: 0 };

  mode: string | null = null;
  situations: string[] = [];
  provider: string | null = null;
  model: string | null = null;
  bubbles = 0;
  /** Generation attempts for the main reply (1 = first try worked). */
  attempts = 0;
  /** Editor rewrites (a second full generation because the draft had problems). */
  rewrites = 0;
  /** Extra small calls after the rewrite: English translation, Urdu-script fix. */
  fixCalls = 0;

  constructor(
    private readonly ids: { conversationId: string; characterId: string },
    /** The user's newest message in this burst was stored at this time (what the user is waiting since). */
    private readonly userMessageAt: Date | null,
    private readonly pendingCount: number,
    /** Checks before the turn started (only for the turn started directly by the user's request). */
    private readonly gateMs: number | null = null,
  ) {}

  /** Adds the time since the previous mark (or the start) to `stage`. */
  mark(stage: string): void {
    const now = Date.now();
    this.stages[stage] = (this.stages[stage] ?? 0) + (now - this.lastMark);
    this.lastMark = now;
  }

  /** Adds time measured elsewhere (e.g. the burst wait before the turn started). */
  addStage(stage: string, ms: number): void {
    this.stages[stage] = (this.stages[stage] ?? 0) + Math.max(0, Math.round(ms));
  }

  /** The first bubble was stored and sent. */
  firstBubble(): void {
    if (this.firstBubbleAt === null) this.firstBubbleAt = Date.now();
  }

  /** Called by the cost ledger for every Gemini call made during this turn. */
  addAICall(t: { input: number; cached: number; output: number; costUsd: number } | null): void {
    if (this.finished) return;
    if (!t) {
      this.ai.failedCalls += 1;
      return;
    }
    this.ai.calls += 1;
    this.ai.input += t.input;
    this.ai.cached += t.cached;
    this.ai.output += t.output;
    this.ai.costUsd += t.costUsd;
  }

  /** Builds the row (exported for tests). */
  toRow(outcome: TurnOutcome, now = Date.now()) {
    return {
      conversationId: this.ids.conversationId,
      characterId: this.ids.characterId,
      outcome,
      mode: this.mode,
      situations: this.situations.slice(0, 10),
      provider: this.provider,
      model: this.model,
      pendingCount: this.pendingCount,
      bubbles: this.bubbles,
      attempts: this.attempts,
      rewrites: this.rewrites,
      fixCalls: this.fixCalls,
      aiCalls: this.ai.calls,
      aiFailedCalls: this.ai.failedCalls,
      aiInputTokens: this.ai.input,
      aiCachedTokens: this.ai.cached,
      aiOutputTokens: this.ai.output,
      aiCostUsd: Number(this.ai.costUsd.toFixed(8)),
      gateMs: this.gateMs,
      userWaitMs: this.firstBubbleAt !== null && this.userMessageAt ? Math.max(0, this.firstBubbleAt - this.userMessageAt.getTime()) : null,
      firstBubbleMs: this.firstBubbleAt !== null ? this.firstBubbleAt - this.startedAt : null,
      totalMs: now - this.startedAt,
      stages: { ...this.stages },
    };
  }

  /** Writes the row once. Fire and forget. */
  finish(outcome: TurnOutcome): void {
    if (this.finished) return;
    if (outcome !== 'aborted') this.mark('finish');
    this.finished = true;
    const row = this.toRow(outcome);
    logger.info('chat.turn', {
      outcome,
      mode: row.mode,
      model: row.model,
      userWaitMs: row.userWaitMs,
      firstBubbleMs: row.firstBubbleMs,
      totalMs: row.totalMs,
      aiCalls: row.aiCalls,
      rewrites: row.rewrites,
      costUsd: row.aiCostUsd,
      stages: row.stages,
    });
    if (process.env['CHAT_TURN_METRICS'] === 'false') return;
    void prisma.chatTurnMetric
      .create({ data: row })
      .catch((err: unknown) => logger.warn(`Chat turn metric not saved: ${err instanceof Error ? err.message : 'Unknown'}`));
  }
}
