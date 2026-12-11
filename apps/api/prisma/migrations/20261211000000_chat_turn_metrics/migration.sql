-- Phase 0: per-turn timing and AI cost (no message text, no user id). Additive: a new table.
-- CreateTable
CREATE TABLE "chat_turn_metrics" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "character_id" UUID NOT NULL,
    "outcome" VARCHAR(20) NOT NULL,
    "mode" VARCHAR(20),
    "situations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "provider" VARCHAR(50),
    "model" VARCHAR(100),
    "pending_count" INTEGER NOT NULL DEFAULT 1,
    "bubbles" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "rewrites" INTEGER NOT NULL DEFAULT 0,
    "fix_calls" INTEGER NOT NULL DEFAULT 0,
    "ai_calls" INTEGER NOT NULL DEFAULT 0,
    "ai_failed_calls" INTEGER NOT NULL DEFAULT 0,
    "ai_input_tokens" INTEGER NOT NULL DEFAULT 0,
    "ai_cached_tokens" INTEGER NOT NULL DEFAULT 0,
    "ai_output_tokens" INTEGER NOT NULL DEFAULT 0,
    "ai_cost_usd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "gate_ms" INTEGER,
    "user_wait_ms" INTEGER,
    "first_bubble_ms" INTEGER,
    "total_ms" INTEGER NOT NULL,
    "stages" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_turn_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chat_turn_metrics_created_at_idx" ON "chat_turn_metrics"("created_at" DESC);

-- CreateIndex
CREATE INDEX "chat_turn_metrics_character_id_created_at_idx" ON "chat_turn_metrics"("character_id", "created_at" DESC);

