import { isRomanceCharacter, isTeen } from '../../users/ageGate.js';
import { recordSafetyMoments } from '../../console/safetyMoments.js';
import { giveBackMessage, limitsEnforced, useMessage } from '../../billing/messageAllowance.js';
import { spendCapReached } from '../../ai/telemetry/spendGuard.js';

/** Midnight in India (when the daily caps reset), as an ISO time. */
const nextIstMidnight = (): string => {
  const ist = new Date(Date.now() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - 330 * 60_000).toISOString();
};
import { setAICostContext } from '../../ai/telemetry/aiCostLedger.js';
import { Response, Request } from 'express';
import { prisma } from '../../../infrastructure/database/prisma.js';
import { logger } from '../../../config/logger.js';
import { ErrorCode, SYSTEM_CONSTANTS } from '@ai-companion/config';
import {
  NotFoundError,
  ForbiddenError,
} from '../../../shared/errors/AppError.js';
import { CharacterService } from '../../characters/services/character.service.js';
import { ContextBuilder } from '../engine/contextBuilder.js';
import { ConversationLockManager } from './conversationLock.service.js';
import { ModerationService } from '../../moderation/moderation.service.js';
import { AIOrchestrator } from '../../../infrastructure/ai/AIOrchestrator.js';
import { AuditService } from '../../audit/audit.service.js';
import { MemoryContextProvider } from '../../memory/services/memoryContext.provider.js';
import { ConversationSummaryService } from '../../memory/services/conversationSummary.service.js';
import { RelationshipContextProvider } from '../../relationships/services/relationshipContext.provider.js';
import type { SendMessageInput } from '@ai-companion/validation';
import { SafetyService } from '../../safety/services/SafetyService.js';
import { AbusePreventionService } from '../../safety/services/AbusePreventionService.js';
import { EnforcementService } from '../../safety/services/EnforcementService.js';
import { AIEconomicsService } from '../../analytics/services/AIEconomicsService.js';
import { UserGoalService } from '../../characters/engine/UserGoalService.js';
import { CharacterRuntimeSnapshotService } from '../../characters/engine/CharacterRuntimeSnapshotService.js';
import { chatAIRoutes, needsStrongModel, platformChatRouting } from '../../ai/routing/aiRoutes.js';
import { getSetting } from '../../console/appSettings.js';
import { localizeSafetyText, regionFromTimezone } from '../../../shared/region.js';
import { personaPackFor } from '../human/personaPacks/index.js';
import { extendStoryInBackground, takeStoryBeat } from '../human/story.js';
import { asksIfAI as asksIfAIQuestion, classifySituations } from '../human/situation.js';
import { localHourIn } from '../human/emotionalState.js';
import { addTask, formatProfile, formatProgress, localToday, openTask, takeDueEvents, UserProfileService } from '../../memory/services/userProfile.service.js';
import { updateMomentContext } from '../human/emotionalState.js';
import { atLeast, buildHumanPrompt, planReply, type BondStage } from '../human/compactPrompt.js';
import { saysUnder18, addDatedThreads, applyUserTurn, loadLifeState, localDate, markCrisis, readUserMood, rememberDoing, rememberTask, rememberTold, restoreTaskThread, saveLifeState, herDayLine, milestoneLine } from '../human/lifeState.js';
import { crisisSupportMessages, ensureSafetyLines, isCrisisMessage } from '../human/crisisSupport.js';
import { dropUnsaidTasks } from '../human/taskGuard.js';
import { hasDevanagari, romanizeDevanagari, unbracketAsides } from '../human/script.js';
import { extractCode, isCodeBubble, looksLikeUnfencedCode, restoreCode } from '../human/codeBlocks.js';
import { checkCodeSyntax, describeIssues, type CodeIssue } from '../human/codeCheck.js';
import { detectRequest, extractDeliveredTag, stillOpen, wasDelivered, type OpenRequest } from '../human/requests.js';
import { applyProjectPatch, extractProjectTag, inviteIdea, projectLines, sharedProjectLines, type ProjectPatch } from '../human/project.js';
import { extractTaskTag, isTeachingMoment } from '../human/mentor.js';
import { activeCourse, applyCoursePatch, claimsPlanFollowed, continuesCourse, NO_PLAN_YET, courseLines, courseProblems, courseReminder, answersCheck, announcesPass, detectCourseRequest, extractCourseTag, settleCoursePatch, type CoursePatch } from '../human/course.js';
import { mentionsTask } from '../human/taskFollowUp.js';
import { boredByHerTalk, conversationLanguage, englishSentences, isEnglish, languageChoice, REFUSES_TOPIC, topicWordsOf } from '../human/userFirst.js';
import { afterSomeoneElseNote, inSomeoneElseMoment, romanceMomentName, romanceNote, romanceWorkTalk, saysLoveBack } from '../human/romanceMoments.js';
import { checkReply, fixTuForms, hasUrduScript, hindiWords, stripWrongAddress } from '../human/replyChecker.js';
import type {
  StreamEventType,
  StreamMessageCompletedPayload,
  StreamCrisisSupportPayload,
  StreamLimitReachedPayload,
  StreamMessageFailedPayload,
  StreamHeartbeatPayload,
  StreamMessageSavedPayload,
  StreamMessageQueuedPayload,
  StreamMessageBubblePayload,
  StreamReplyStatusPayload,
  AIProviderName,
} from '@ai-companion/types';
import { AIGateway } from '../../ai/gateway/AIGateway.js';
import { NotificationDeliveryEngine } from '../../notifications/services/NotificationDeliveryEngine.js';
import { Realtime } from '../../../infrastructure/realtime/realtime.js';
import { ReminderIntent } from '../../notifications/services/reminderIntent.service.js';
import { scheduleAfterReply } from './afterReply.service.js';
import { GiftService, isGiftText } from '../../billing/gifts.service.js';
import { TurnMetrics, type TurnOutcome } from './turnMetrics.js';

/** Share of replies whose full prompt is kept (default 1 in 100). */
const promptSnapshotSample = (): number => {
  const v = Number(process.env['PROMPT_SNAPSHOT_SAMPLE'] ?? 0.01);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.01;
};

/** "can you give me code?", "script likh do" — a code answer needs more room than a chat reply. */
const ASKS_FOR_CODE = /\b(code|script|program|snippet|function|example code|implement|likh (do|ke do)|bana (do|ke do))\b/i;

/** "tum bahut sawaal poochti ho" — they want her to stop asking. */
const TIRED_OF_QUESTIONS = /(bahut|zyada|itne|kitne) (sawaal|sawal|questions?)|sawaal (mat|band)|too many questions|stop asking|interrogat|poochti rehti|poochte rehte|puchti rehti/i;


export class StreamingChatService {
  // Registry of active stream AbortControllers for real-time cancellation
  private static activeStreams: Map<string, { abortController: AbortController; userId: string }> = new Map();

  /**
   * Human-style chat turns.
   *
   * - The user's message is stored immediately and is never refused because the character is busy.
   * - One "turn" runs per conversation at a time (Redis lock). A message sent while a turn is running
   *   is stored and answered by that turn.
   * - A turn waits briefly after the user's last message so a burst is answered together, then writes
   *   one reply to every unanswered message.
   * - The reply is delivered as one or more short messages ("bubbles"), each stored separately and
   *   paced like typing. If the user writes again mid-reply, the remaining bubbles are dropped and the
   *   new messages are answered next — like a person who stops mid-thought when interrupted.
   * - Provider failures are retried; nothing fake is ever posted. If the AI stays unavailable the
   *   user's messages remain unanswered and a retry (or their next message) answers them.
   */
  private static readonly MAX_BUBBLES = 8;
  private static readonly MAX_TURNS_PER_REQUEST = 6;
  // Also "[next]": models sometimes drop a bracket, and the literal marker showed up as a bubble.
  private static readonly BUBBLE_DELIMITER = /\s*(?:\[\[?\s*next\s*\]\]?|\{\{\s*next\s*\}\})\s*/gi;
  private static readonly SAFE_FALLBACK =
    'Main abhi iss baare mein baat nahi kar sakti, par batao tumhara din kaisa chal raha hai?';

  /** Quiet period after the user's last message before replying (tests set this low). */
  private static burstQuietMs(): number {
    return Number(process.env['CHAT_BURST_QUIET_MS'] ?? 1200);
  }

  /** 1 = human typing pace between bubbles; 0 disables pauses (tests). */
  private static pacingScale(): number {
    return Number(process.env['CHAT_PACING_SCALE'] ?? 1);
  }

  public static async streamMessage(
    req: Request,
    res: Response,
    userId: string,
    conversationId: string,
    input: SendMessageInput & {
      /** Server-internal: answer the conversation's unanswered messages without storing a new one. */
      answerPendingOnly?: boolean;
    },
  ): Promise<void> {
    const requestStartedAt = Date.now();
    let lockToken: string | null = null;
    let heartbeatTimer: NodeJS.Timeout | null = null;
    let clientGone = false;
    const abortController = new AbortController();
    const turnKey = `turn:${conversationId}`;
    let lastAttemptedSeq = 0;

    const send = <T>(event: StreamEventType, data: T) => {
      if (clientGone || res.writableEnded) return;
      if (!res.headersSent) this.initSseResponse(res);
      this.emitSseEvent<T>(res, event, data);
    };

    try {
      const conversation = await this.loadOwnedConversation(conversationId, userId);
      await EnforcementService.assertUserNotRestricted(userId, 'CANNOT_SEND_MESSAGES');
      // Romance characters are 18+ (users/ageGate.ts).
      if (isRomanceCharacter(conversation.character) && (await isTeen(userId))) {
        this.sendSingleSseError(res, ErrorCode.AGE_RESTRICTED, 'This chat is for 18+ only.');
        return;
      }

      let saved: { id: string; sequenceNumber: number; createdAt: Date; clientRequestId: string | null } | null = null;

      if (!input.answerPendingOnly) {
        const content = input.content.trim();

        const abuseCheck = await AbusePreventionService.evaluatePromptVelocity(userId);
        if (!abuseCheck.isAllowed) {
          this.sendSingleSseError(res, ErrorCode.RATE_LIMIT_EXCEEDED, abuseCheck.reason || 'Too many messages. Please slow down.');
          return;
        }

        // Idempotent: a resent request (same clientRequestId) reuses the stored message.
        const existing = input.clientRequestId
          ? await prisma.message.findFirst({
              where: { conversationId, role: 'user', clientRequestId: input.clientRequestId },
              select: { id: true, sequenceNumber: true, createdAt: true, clientRequestId: true },
            })
          : null;

        // Today's allowance (free 0 / premium 150 + message packs). A new message only — a resend is free.
        // Given back if safety stops the message (no reply = nothing to pay for).
        let allowance: Awaited<ReturnType<typeof useMessage>> | null = null;
        // Off until BILLING_ENFORCE_LIMITS=true.
        if (!existing) {
          allowance = await useMessage(userId, content);
          if (!allowance.allowed) {
            this.initSseResponse(res);
            this.emitSseEvent<StreamLimitReachedPayload>(res, 'limit.reached', {
              conversationId,
              reason: allowance.reason ?? 'free_limit',
              used: allowance.used,
              limit: allowance.limit,
              premium: allowance.premium,
              resetsAt: allowance.resetsAt,
            });
            res.end();
            return;
          }
        }

        const inputSafety = await SafetyService.evaluateInput({
          surface: 'INPUT',
          content,
          userId,
          characterId: conversation.characterId,
          conversationId,
          requestId: req.headers['x-request-id'] as string,
        });
        if (inputSafety.decision === 'BLOCK' || inputSafety.decision === 'ESCALATE') {
          await giveBackMessage(userId, allowance);
          if (isCrisisMessage(content)) return this.sendCrisisSupport(res, conversation, userId, content);
          this.sendSingleSseError(res, ErrorCode.CONTENT_MODERATION_BLOCKED, inputSafety.reason || 'Message blocked by safety policy.');
          return;
        }

        const moderationResult = await ModerationService.checkUserMessage(userId, conversationId, content);
        if (!moderationResult.isAllowed) {
          await giveBackMessage(userId, allowance);
          if (isCrisisMessage(content)) return this.sendCrisisSupport(res, conversation, userId, content);
          this.sendSingleSseError(res, ErrorCode.CONTENT_MODERATION_BLOCKED, moderationResult.reason || 'Content blocked by moderation policy');
          return;
        }

        // Once coins are charged (payments live), a gift message must have been paid for (POST
        // /conversations/:id/gifts, same clientRequestId) — typing "[Sent a Gift: 💍 Diamond Ring]" by hand gets no
        // gift. Before that, gifts are free and older apps that send them directly keep working.
        if (
          !existing &&
          isGiftText(content) &&
          (await limitsEnforced()) &&
          !(await GiftService.claimPaid(userId, input.clientRequestId, content))
        ) {
          this.sendSingleSseError(res, ErrorCode.BAD_REQUEST, 'Send gifts with the gift button.');
          return;
        }

        // The daily AI spending cap (audit H-1): once reached, new replies pause until midnight IST.
        if (!existing && (await spendCapReached())) {
          this.initSseResponse(res);
          this.emitSseEvent<StreamLimitReachedPayload>(res, 'limit.reached', {
            conversationId,
            reason: 'service_busy',
            used: 0,
            limit: 0,
            premium: false,
            resetsAt: nextIstMidnight(),
          });
          res.end();
          return;
        }

        // A WhatsApp-style reply: only to a message from this same chat.
        const replyTo = input.replyToMessageId
          ? await prisma.message.findFirst({ where: { id: input.replyToMessageId, conversationId }, select: { id: true } })
          : null;
        saved =
          existing ??
          (await this.createSequencedMessage(conversationId, {
            senderType: 'USER',
            role: 'user',
            content,
            status: 'SENT',
            replyToMessageId: replyTo?.id ?? null,
            clientRequestId: input.clientRequestId,
            idempotencyKey: input.idempotencyKey,
            // No message_parts copy: the text lives in `content`, and nothing reads parts (it doubled storage).
          }));
      }

      this.initSseResponse(res);
      // The response closing before we end it = the phone hung up (left the chat or the app). The
      // request's own 'close' fires as soon as its body is read on current Node, so it can't tell.
      res.on('close', () => {
        // The turn keeps running without the client: the reply is stored, shown on return, and
        // sent as a notification.
        if (!res.writableEnded) clientGone = true;
      });

      if (saved) {
        send<StreamMessageSavedPayload>('message.saved', {
          messageId: saved.id,
          conversationId,
          clientRequestId: saved.clientRequestId,
          sequenceNumber: saved.sequenceNumber,
          createdAt: saved.createdAt.toISOString(),
        });
        await prisma.conversation.update({
          where: { id: conversationId },
          data: { lastMessageAt: new Date(), lastMessageSnippet: input.content.trim().slice(0, 120) },
        });
        // Their other phones show the message they just sent; admin numbers tick up.
        Realtime.publish(userId, { type: 'conversation.updated', conversationId, characterId: conversation.characterId });
        Realtime.activity();
      }

      lockToken = await ConversationLockManager.acquireLock(conversationId, userId);
      if (!lockToken) {
        if (saved) {
          send<StreamMessageQueuedPayload>('message.queued', {
            messageId: saved.id,
            conversationId,
            clientRequestId: saved.clientRequestId,
          });
        }
        return;
      }

      heartbeatTimer = setInterval(() => {
        send<StreamHeartbeatPayload>('heartbeat', { timestamp: new Date().toISOString() });
      }, SYSTEM_CONSTANTS.CHAT.HEARTBEAT_INTERVAL_MS);
      this.activeStreams.set(turnKey, { abortController, userId });

      lastAttemptedSeq = await this.runTurns({
        conversation,
        userId,
        lockToken,
        abortController,
        send,
        isClientGone: () => clientGone,
        requestId: req.headers['x-request-id'] as string | undefined,
        // Checks, saving the message and taking the lock — before the first turn starts.
        gateMs: Date.now() - requestStartedAt,
      });
      send<Record<string, string>>('turn.completed', { conversationId });
    } catch (err: any) {
      // Not your conversation / not allowed: a plain 404/403 before anything is streamed (not a 200 stream).
      if (!res.headersSent && (err instanceof NotFoundError || err instanceof ForbiddenError)) {
        res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
        return;
      }
      logger.error(`Error during chat turn: ${err.message}`, { stack: err.stack });
      send<StreamMessageFailedPayload>('message.failed', {
        conversationId,
        errorCode: err.code || ErrorCode.AI_GENERATION_FAILED,
        errorMessage: err.message || 'Something went wrong. Please try again.',
        retryable: !(err instanceof NotFoundError || err instanceof ForbiddenError),
      });
    } finally {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (lockToken) {
        this.activeStreams.delete(turnKey);
        await ConversationLockManager.releaseLock(conversationId, lockToken);
        // A message stored between the turn's last check and the release would otherwise wait for
        // the user's next message: answer it now in the background.
        if (!abortController.signal.aborted) {
          const leftover = await this.pendingUserMessages(conversationId).catch(() => []);
          if (leftover.some((m) => m.sequenceNumber > lastAttemptedSeq)) {
            this.answerInBackground(conversationId, userId);
          }
        }
      }
      if (!res.writableEnded) res.end();
    }
  }

  private static async loadOwnedConversation(conversationId: string, userId: string) {
    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId, deletedAt: null },
      include: { character: true, user: { include: { profile: true } } },
    });
    if (!conversation) {
      throw new NotFoundError('Conversation not found', ErrorCode.CONVERSATION_NOT_FOUND);
    }
    if (conversation.userId !== userId) {
      throw new ForbiddenError('Access denied to this conversation', ErrorCode.CONVERSATION_ACCESS_DENIED);
    }
    return conversation;
  }

  /** Runs a turn for messages that arrived after the previous turn released the lock. */
  private static answerInBackground(conversationId: string, userId: string): void {
    void (async () => {
      const token = await ConversationLockManager.acquireLock(conversationId, userId);
      if (!token) return; // another turn is already handling it
      const turnKey = `turn:${conversationId}`;
      const abortController = new AbortController();
      this.activeStreams.set(turnKey, { abortController, userId });
      try {
        const conversation = await this.loadOwnedConversation(conversationId, userId);
        await this.runTurns({
          conversation,
          userId,
          lockToken: token,
          abortController,
          send: () => undefined,
          isClientGone: () => true,
        });
      } finally {
        this.activeStreams.delete(turnKey);
        await ConversationLockManager.releaseLock(conversationId, token);
      }
    })().catch((err) => logger.warn(`Background chat turn failed: ${err instanceof Error ? err.message : 'Unknown'}`));
  }

  /**
   * Answers unanswered user messages until none are left. Returns the highest user sequence number
   * it attempted, so the caller can tell whether anything arrived afterwards.
   */
  private static async runTurns(params: {
    conversation: Awaited<ReturnType<typeof StreamingChatService.loadOwnedConversation>>;
    userId: string;
    lockToken: string;
    abortController: AbortController;
    send: <T>(event: StreamEventType, data: T) => void;
    isClientGone: () => boolean;
    requestId?: string;
    gateMs?: number;
  }): Promise<number> {
    const { conversation, lockToken, abortController } = params;
    const characterRuntime = await CharacterService.resolveRuntime(
      conversation.characterId,
      conversation.characterVersionId || undefined,
    );
    let lastAttemptedSeq = 0;

    for (let turn = 0; turn < this.MAX_TURNS_PER_REQUEST && !abortController.signal.aborted; turn++) {
      const burstStartedAt = Date.now();
      await this.waitForBurstToFinish(conversation.id, params.isClientGone, abortController.signal);
      const burstWaitMs = Date.now() - burstStartedAt;
      const pending = await this.pendingUserMessages(conversation.id);
      if (pending.length === 0) break;
      const attempted = pending[pending.length - 1]!.sequenceNumber;
      if (attempted <= lastAttemptedSeq) break; // nothing new since a failed attempt: stop retrying here
      lastAttemptedSeq = attempted;

      // Only refreshes the lock's timer: never make the reply wait a Redis round trip for it.
      void ConversationLockManager.extendLock(conversation.id, lockToken);
      let answered = false;
      try {
        answered = await this.replyToPending({ ...params, characterRuntime, pending, gateMs: turn === 0 ? params.gateMs : undefined, burstWaitMs });
      } finally {
        Realtime.publish(params.userId, { type: 'typing', conversationId: conversation.id, characterId: conversation.characterId, typing: false });
      }
      if (!answered) break;
    }
    return lastAttemptedSeq;
  }

  /** User messages after the character's latest delivered message (up to the last 10). */
  private static async pendingUserMessages(conversationId: string) {
    const lastReply = await prisma.message.findFirst({
      where: { conversationId, role: 'assistant', status: { in: ['COMPLETED', 'SENT'] } },
      orderBy: { sequenceNumber: 'desc' },
      select: { sequenceNumber: true },
    });
    const pending = await prisma.message.findMany({
      where: { conversationId, role: 'user', sequenceNumber: { gt: lastReply?.sequenceNumber ?? 0 } },
      orderBy: { sequenceNumber: 'desc' },
      take: 10,
      select: { id: true, content: true, sequenceNumber: true, replyToMessageId: true, createdAt: true },
    });
    return pending.reverse();
  }

  /** Waits until the user has paused typing (or a short maximum), so bursts are answered together. */
  private static async waitForBurstToFinish(conversationId: string, isClientGone: () => boolean, signal: AbortSignal) {
    const quietMs = this.burstQuietMs();
    if (quietMs <= 0 || isClientGone()) return;
    const maxWaitMs = quietMs * 3.5;
    const started = Date.now();
    while (!signal.aborted && Date.now() - started < maxWaitMs) {
      const last = await prisma.message.findFirst({
        where: { conversationId, role: 'user' },
        orderBy: { sequenceNumber: 'desc' },
        select: { createdAt: true },
      });
      const quietFor = Date.now() - (last?.createdAt.getTime() ?? 0);
      if (quietFor >= quietMs) return;
      await new Promise((r) => setTimeout(r, Math.min(quietMs - quietFor, 400)));
    }
  }

  /** Pause before the next bubble, proportional to its length like real typing. */
  /**
   * How long a person would take to send this text on a phone: a moment to think, then about 10
   * characters a second — capped, so a long answer doesn't take minutes ("typing…" shows meanwhile).
   * Four long paragraphs within seconds is what gave the AI away.
   */
  private static typingDelayMs(text: string): number {
    // Code is pasted, not typed.
    if (isCodeBubble(text)) return Math.round((1800 + Math.floor(Math.random() * 800)) * this.pacingScale());
    const thinking = 600 + Math.floor(Math.random() * 700);
    const typing = text.length * 100;
    return Math.round(Math.min(12_000, Math.max(1200, thinking + typing)) * this.pacingScale());
  }

  /**
   * How much to say, from what the user sent — the way a person matches the other side:
   * - task: they asked for real help (plan, steps, explanation) → a full answer is welcome
   * - deep: a longer or emotional message → a warmer, slightly fuller reply
   * - casual: everything else ("hii", "ok", "dhaba") → 1–2 tiny texts
   */
  private static replyStyleFor(userText: string): {
    mode: 'casual' | 'deep' | 'task';
    maxTokens: number;
    maxBubbles: number;
    maxBubbleChars: number;
    hint: string;
  } {
    const text = userText.toLowerCase();
    const isTask =
      /\b(plan|diet|workout|routine|schedule|recipe|steps?|tips|list|explain|samjha(o|na)|bana\s*(do|de|dijiye)|banao|kaise\s+(kare|karu|karein|karna)|how\s+(to|do|can)|guide|suggest)\b/.test(text) ||
      // Same test the open-request memory uses ("3 photo ideas do"), so both agree it's a request.
      detectRequest(userText, { codeDomain: false }) !== null ||
      userText.length > 280;
    if (isTask) {
      return { mode: 'task', maxTokens: 900, maxBubbles: 4, maxBubbleChars: 2000, hint: 'They asked for real help: a short opener, the complete answer in one clean message with short lines, then one short follow-up.' };
    }
    const isDeep =
      userText.length > 120 ||
      /\b(sad|udaas|udas|dukhi|rona|cry|lonely|akela|akeli|depress|stress|tension|pareshan|dar|anxious|breakup|miss\s+you|yaad|mood\s+off|hurt|alone|bura\s+lag)\b/.test(text);
    if (isDeep) {
      return { mode: 'deep', maxTokens: 260, maxBubbles: 3, maxBubbleChars: 220, hint: 'They shared something personal: reply warmly in 2 or 3 short texts. Listen more than you talk.' };
    }
    return { mode: 'casual', maxTokens: 140, maxBubbles: 2, maxBubbleChars: 110, hint: 'Casual text: reply in 1 or 2 tiny texts (3 to 12 words each), like a real person on WhatsApp.' };
  }

  /** Final human-texting cleanup: no bracketed asides, ≤1 emoji per text, casual texts kept short. */
  private static polishBubbles(bubbles: string[], style: { mode: string; maxBubbles: number; maxBubbleChars: number }): string[] {
    const emojiRe = /\p{Extended_Pictographic}(\uFE0F|\u200D\p{Extended_Pictographic})*/gu;
    const out: string[] = [];
    if (style.mode !== 'task') {
      // Casual/personal chat: a line break is really a new text, and lists don't belong in texting.
      bubbles = bubbles
        .flatMap((b) => b.split('\n'))
        .map((l) => l.trim())
        .filter((l) => l && !/^([-*•]|\d+[.)])\s/.test(l) && !/:\s*$/.test(l) && !/^[\d\s.)*•-]+$/.test(l));
    }
    for (let raw of bubbles) {
      // "(Abhi chalein? 😏)" → "Abhi chalein? 😏" ; drop pure stage directions like "(smiles)".
      raw = raw.replace(/^\((.*)\)$/s, '$1').replace(/\((smiles?|laughs?|winks?|blushes|hugs?|sighs?)\)/gi, '').trim();
      if (!raw) continue;
      // A bracketed side note mid-text ("(PR baad mein karenge)") becomes part of the sentence.
      raw = unbracketAsides(raw);
      // Unbracketed stage directions ("softly, with a pause") aren't texts.
      if (/^(softly|gently|quietly|smiles?|laughs?|giggles?|sighs?|pauses?|blushes|winks?)\b[^.?!]{0,30}$/i.test(raw) || /^with a (pause|smile|sigh|laugh)\b/i.test(raw)) continue;
      if (style.mode !== 'task') {
        // Keep only the first emoji in a text.
        let seen = 0;
        raw = raw.replace(emojiRe, (m) => (seen++ === 0 ? m : '')).replace(/[ \t]{2,}/g, ' ').trim();
        // Too long for a text: keep whole sentences up to the limit.
        if (raw.length > style.maxBubbleChars) {
          const sentences = raw.match(/[^.!?…।\n]+[.!?…।]*[\s]*/g) ?? [raw];
          let kept = '';
          for (const sentence of sentences) {
            if ((kept + sentence).trim().length > style.maxBubbleChars && kept) break;
            kept += sentence;
          }
          raw = kept.trim();
        }
      }
      // A text trailing off mid-thought ("pehle yeh karo—"): keep the complete part, else drop it.
      if (style.mode !== 'task' && (/[—–:\-,]\s*$/.test(raw) || /\b(ki|ke|aur|par|lekin|magar|kyunki|jo|and|but|because|so|that)\s*$/i.test(raw))) {
        const lastEnd = Math.max(...['.', '!', '?', '…', '।'].map((p) => raw.lastIndexOf(p)));
        raw = lastEnd > 0 ? raw.slice(0, lastEnd + 1).trim() : '';
      }
      if (raw) out.push(raw);
      if (style.mode === 'task' && out.length >= style.maxBubbles) break;
    }
    if (out.length <= style.maxBubbles) return out;
    // More lines than texts allowed: one sentence split over lines ("mujhe pata hi tha tum" / "crack kar loge")
    // lost its end and was sent cut off. Join the rest onto the last text when that stays a short text.
    const kept = out.slice(0, style.maxBubbles);
    const joined = [kept[kept.length - 1], ...out.slice(style.maxBubbles)].join(' ');
    if (joined.length <= Math.round(style.maxBubbleChars * 1.6)) kept[kept.length - 1] = joined;
    return kept;
  }

  /**
   * Asked "are you real / an AI?", the character must never claim to be human (app-store and
   * consumer-protection requirement). Some models dodge ("real hoon, par digital version mein"), so a
   * text that claims to be real without admitting to being an AI is replaced by a warm disclosure.
   */
  private static ensureAIDisclosure(bubbles: string[]): string[] {
    const admitsAI = bubbles.some((b) => /\b(ai|a\.i\.|artificial|virtual companion|ai companion)\b/i.test(b));
    if (admitsAI) return bubbles;
    // Last resort only (the editor pass asks the character for its own honest line first).
    const disclosure = `Main AI hoon 🙂 — par ye baatein meri taraf se sach mein hoti hain`;
    const claimsHuman = (b: string) => /\b(real|asli|insaan|human|zinda|sach mein hoon)\b/i.test(b);
    const idx = bubbles.findIndex(claimsHuman);
    if (idx >= 0) {
      const next = [...bubbles];
      next[idx] = disclosure;
      return next;
    }
    return [disclosure, ...bubbles].slice(0, Math.max(bubbles.length, 2));
  }

  /** Plain-text cleanup of a model reply (protocol tags, markdown). */
  private static cleanModelText(text: string): string {
    return text
      .replace(/\[USER_MESSAGE_START\][\s\S]*?\[USER_MESSAGE_END\]\s*/gi, '')
      .replace(/\[(USER|SYSTEM)_MESSAGE_(START|END)\]/gi, '')
      .replace(/\[SYSTEM_MESSAGE_START\][\s\S]*?\[SYSTEM_MESSAGE_END\]\s*/gi, '')
      // Internal markers the model sometimes leaks ("[[thought …", "[[note]]"); [[next]] splits bubbles and stays.
      .replace(/\[\[(?!\s*next\s*\]\])[^\]\n]*\]\]/gi, '')
      .replace(/\[\[(?!\s*next\s*\]\])[^\]\n]*$/gim, '')
      // Chat bubbles are plain text: drop markdown the model sometimes adds (**bold**, # headings).
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?]|$)/g, '$1$2')
      .replace(/^\s*(-{3,}|_{3,}|\*{3,})\s*$/gm, '')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /** Splits a reply into chat bubbles on the [[next]] marker the model is asked to use. */
  private static splitBubbles(text: string): string[] {
    let parts = text
      .split(this.BUBBLE_DELIMITER)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 1) {
      // The model sometimes separates casual messages with blank lines or single line breaks instead
      // of the marker. Split those — but never a structured answer (a list, a plan, long text).
      const text = parts[0]!;
      const structured = /^\s*([-*•]|\d+[.)])\s/m.test(text) || /^[^\n]{1,40}:\s*$/m.test(text) || /^\s*[A-Z][\w ]{1,30}:\s+\S/m.test(text);
      if (!structured) {
        const paragraphs = text.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
        if (paragraphs.length > 1 && paragraphs.length <= 6 && paragraphs.every((p) => p.length <= 320)) {
          parts = paragraphs;
        } else {
          const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
          if (lines.length > 1 && lines.length <= 6 && lines.every((l) => l.length <= 220)) parts = lines;
        }
      }
    }
    if (parts.length > this.MAX_BUBBLES) {
      parts = [...parts.slice(0, this.MAX_BUBBLES - 1), parts.slice(this.MAX_BUBBLES - 1).join('\n')];
    }
    return parts;
  }

  /** Stores a message at the next sequence number (serialised per conversation). */
  private static async createSequencedMessage(conversationId: string, data: Record<string, unknown>) {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${conversationId}))`;
      const agg = await tx.message.aggregate({ where: { conversationId }, _max: { sequenceNumber: true } });
      return tx.message.create({
        data: { ...(data as object), conversationId, sequenceNumber: (agg._max.sequenceNumber ?? 0) + 1 } as never,
        select: { id: true, sequenceNumber: true, createdAt: true, clientRequestId: true },
      });
    });
  }

  /** One turn, timed: where the time and the AI money went (chat_turn_metrics, see turnMetrics.ts). */
  private static async replyToPending(params: {
    conversation: Awaited<ReturnType<typeof StreamingChatService.loadOwnedConversation>>;
    characterRuntime: Awaited<ReturnType<typeof CharacterService.resolveRuntime>>;
    pending: Array<{ id: string; content: string; sequenceNumber: number; replyToMessageId?: string | null; createdAt?: Date }>;
    userId: string;
    lockToken: string;
    abortController: AbortController;
    send: <T>(event: StreamEventType, data: T) => void;
    isClientGone: () => boolean;
    requestId?: string;
    gateMs?: number;
    burstWaitMs?: number;
  }): Promise<boolean> {
    const { pending } = params;
    const metrics = new TurnMetrics(
      { conversationId: params.conversation.id, characterId: params.conversation.characterId },
      pending[pending.length - 1]?.createdAt ?? null,
      pending.length,
      params.gateMs ?? null,
    );
    if (params.burstWaitMs !== undefined) metrics.addStage('burstWait', params.burstWaitMs);
    let outcome: TurnOutcome = 'failed';
    try {
      const answered = await this.replyToPendingTimed({ ...params, metrics });
      outcome = answered
        ? 'replied'
        : params.abortController.signal.aborted
          ? 'aborted'
          : metrics.attempts > 0 && !metrics.model
            ? 'failed'
            : 'no_reply';
      return answered;
    } finally {
      metrics.finish(outcome);
    }
  }

  /** Generates one reply for all pending messages and delivers it as paced bubbles. */
  private static async replyToPendingTimed(params: {
    conversation: Awaited<ReturnType<typeof StreamingChatService.loadOwnedConversation>>;
    characterRuntime: Awaited<ReturnType<typeof CharacterService.resolveRuntime>>;
    pending: Array<{ id: string; content: string; sequenceNumber: number; replyToMessageId?: string | null; createdAt?: Date }>;
    userId: string;
    lockToken: string;
    abortController: AbortController;
    send: <T>(event: StreamEventType, data: T) => void;
    isClientGone: () => boolean;
    requestId?: string;
    metrics: TurnMetrics;
  }): Promise<boolean> {
    const { conversation, characterRuntime, pending, userId, send, abortController, metrics } = params;
    const conversationId = conversation.id;
    // Every AI call from here on (reply, rewrites, background updates) is billed to this user and chat, and
    // added to this turn's totals.
    setAICostContext({ userId, characterId: conversation.characterId, conversationId, task: 'chat', turn: metrics });
    const startTime = Date.now();
    const pendingText = pending.map((m) => m.content).join('\n');
    const firstSeq = pending[0]!.sequenceNumber;
    const lastSeq = pending[pending.length - 1]!.sequenceNumber;

    send<Record<string, string>>('typing', { conversationId });
    // The Chats list (and other devices) show "typing…" too.
    Realtime.publish(userId, { type: 'typing', conversationId, characterId: conversation.characterId, typing: true });

    // Context: history before the pending messages; the pending burst is the current user turn.
    const recentMessages = await prisma.message.findMany({
      where: {
        conversationId,
        sequenceNumber: { lt: firstSeq },
        status: { in: ['SENT', 'COMPLETED'] },
        content: { not: '' },
      },
      take: SYSTEM_CONSTANTS.CHAT.SHORT_TERM_CONTEXT_LIMIT,
      orderBy: { sequenceNumber: 'desc' },
      select: { role: true, content: true, createdAt: true },
    });
    const latestSummary = await ConversationSummaryService.getLatestSummary(conversationId);
    // Human-engine characters (a persona pack) get their own compact prompt; goals only feed the legacy
    // prompt, so they're skipped for them.
    const pack = personaPackFor(conversation.character.slug);
    const activeGoal = pack ? null : await UserGoalService.getInstance().getActiveGoal(userId, conversation.characterId);
    const activeGoalText = activeGoal
      ? `Goal Title: "${activeGoal.title}" (Category: ${activeGoal.category}, Progress: ${(activeGoal.progress * 100).toFixed(0)}%)`
      : null;

    const builtContext = await ContextBuilder.buildModelContext({
      characterRuntime,
      recentMessages: recentMessages.reverse(),
      currentUserMessage: pendingText,
      userContext: {
        userId,
        userName: conversation.user.profile?.displayName || 'User',
        preferredLanguage: conversation.user.profile?.preferredLanguage || 'en',
        locale: conversation.user.profile?.locale,
      },
      conversationId,
      memoryProvider: new MemoryContextProvider(),
      relationshipProvider: new RelationshipContextProvider(),
      conversationSummary: latestSummary?.summary,
      activeGoalText,
    });
    metrics.mark('context');

    const providerChain = await this.chatProviderChain(characterRuntime);
    const style = this.replyStyleFor(pendingText);
    // "Remind me at 5 to…": saved now; the reply below confirms it in the character's own words.
    const reminder = ReminderIntent.mightAsk(pendingText)
      ? await ReminderIntent.handle({ userId, characterId: conversation.characterId, conversationId, text: pendingText, timeZone: conversation.user.profile?.timezone })
      : null;
    const gender = String((conversation.character as { gender?: string | null }).gender ?? '').toLowerCase();
    const genderHint = /^(female|woman|f)$/.test(gender)
      ? ' You are female: always use feminine Hindi forms (karti hoon, gayi, bolungi, sakti).'
      : /^(male|man|m)$/.test(gender)
        ? ' You are male: always use masculine Hindi forms (karta hoon, gaya, bolunga, sakta).'
        : '';
    const asksIfAI = asksIfAIQuestion(pendingText);
    const honestyHint = asksIfAI
      ? ' They are asking if you are real: say plainly and warmly that you are an AI companion (not a human), then continue in character.'
      : '';
    // A first chat must feel like a first chat (no "kahan gayab the?", no pretending to know them).
    const firstChatHint =
      recentMessages.length === 0 ? " This is your very first conversation with them: you've never talked before, so don't act like you know them or ask where they were." : '';
    // They replied to a specific message (swipe-to-reply): the character must know which one, even if it's old.
    const quotedIds = pending.map((m) => m.replyToMessageId).filter((id): id is string => Boolean(id));
    const quotedMessages = quotedIds.length
      ? await prisma.message.findMany({ where: { id: { in: quotedIds }, conversationId }, select: { id: true, role: true, content: true } })
      : [];
    const quoteNote = quotedMessages
      .map((q) => `(they are replying to ${q.role === 'assistant' ? 'your' : 'their own'} earlier message: "${q.content.replace(/\s+/g, ' ').slice(0, 300)}")`)
      .join('\n');

    const request = {
      model: providerChain[0]!.model,
      // A one-line hint for THIS turn, last in the prompt, where small models follow it best.
      systemPrompt: `${builtContext.systemPrompt}\n\n[THIS_REPLY] ${style.hint}${genderHint}${honestyHint}${firstChatHint} Only mention things about them that they told you (in this chat or in your recalled memories); never say "you told me" about anything else.`,
      messages: builtContext.messages.map((m) => ({ role: m.role as 'system' | 'user' | 'assistant', content: m.content })),
      temperature: Math.max(0.85, characterRuntime.aiConfig?.temperature || 0.85),
      // Sized to what the user sent: a casual text can't produce a paragraph; a real task has room.
      maxTokens: style.maxTokens,
    };
    if (quoteNote) {
      const last = request.messages[request.messages.length - 1];
      if (last?.role === 'user') request.messages[request.messages.length - 1] = { ...last, content: `${quoteNote}\n${last.content}` };
    }

    // Human engine: characters with a persona pack get the compact, situation-aware prompt.
    const herRecentReplies = recentMessages.filter((m) => m.role === 'assistant').map((m) => m.content);
    let humanMode = false;
    let afterDelivery: (() => Promise<void>) | null = null;
    const mustMention: Array<{ word: string; why: string }> = [];
    // The task she was told to ask about this turn (the editor checks she really did).
    let askAboutTask: string | undefined;
    let plannedText = '';
    // Open request: something they asked for and haven't got yet ("Next code", "diet plan bana do").
    let openRequest: OpenRequest | undefined;
    let mustDeliver = false;
    let settleRequest: ((delivered: boolean) => void) | null = null;
    // Project memory: what a mentor and the user are building together, updated by a hidden tag.
    let saveProject: ((patch: ProjectPatch) => Promise<void>) | null = null;
    let recapProject: string | undefined;
    // Course: a whole language taught in order (human/course.ts), progress kept by a hidden tag.
    let saveCourse: ((patch: CoursePatch) => Promise<void>) | null = null;
    let inCourse = false;
    let courseNote = '';
    let boredOfHer = false;
    let projectNote = '';
    let snoozed: { until: number; count: number; words: string[] } | undefined;
    let hinglishTalker = false;
    let hindiScript = false;
    let allowBro = false;
    let crushWon = false;
    let firstMeeting = false;
    let courseStage: string | undefined;
    // A task a mentor gives in this reply (hidden [[task: …]] line), remembered for follow-up.
    let newTask: string | undefined;
    let turnSituations: string[] = [];
    const region = regionFromTimezone(conversation.user.profile?.timezone);
    if (!pack) {
      // Characters still on the legacy prompt: a crisis or an emergency still gets the right help.
      const safetyMoment = classifySituations(pendingText, null);
      if (safetyMoment.includes('crisis'))
        request.systemPrompt += ' They may be thinking of hurting themselves: drop everything else, stay with them warmly, ask if they are safe right now, and give Tele-MANAS 14416 (free, 24x7); in immediate danger, 112.';
      else if (safetyMoment.includes('emergency'))
        request.systemPrompt += ' They describe symptoms that can be serious: calmly tell them to call 112 or go to the nearest hospital right now. No home tips instead, no teasing.';
    }
    if (pack) {
      const previousUserMessage = await prisma.message.findFirst({
        where: { conversationId, role: 'user', sequenceNumber: { lt: firstSeq } },
        orderBy: { sequenceNumber: 'desc' },
        select: { createdAt: true, content: true },
      });
      const hoursSince = previousUserMessage ? (Date.now() - previousUserMessage.createdAt.getTime()) / 3_600_000 : null;
      const situations = classifySituations(pendingText, hoursSince);
      // "Bolo" quoting their own "Boor dekhoge ??" is the same ask — the quoted message counts too.
      if (!situations.includes('boundary') && quotedMessages.some((q) => q.role === 'user' && classifySituations(q.content, null).includes('boundary')))
        situations.unshift('boundary');
      turnSituations = situations;
      // Admin Safety screen: who, which character, what kind — never the words.
      recordSafetyMoments({ userId, characterId: conversation.characterId, conversationId, messageId: pending[pending.length - 1]?.id, kinds: saysUnder18(pendingText) ? [...situations, 'minor'] : situations });
      // User first: "Oo" right after she talked about herself means they're not into her topic — remember
      // it for this user (no extra model call) and turn to them now.
      // The conversation's language, not one line ("Kitna baar mana karu" was read as English and Dev switched).
      // Their language: what they chose in onboarding until they've written enough to show it, then what they write.
      // (An old default "en" isn't a choice — only a completed LANGUAGE step is.)
      const userTexts = [...recentMessages.filter((m) => m.role === 'user').slice(-4).map((m) => m.content), pendingText];
      const chosenLanguage = languageChoice(conversation.user.profile);
      const writtenEnough = userTexts.some((t) => t.trim().split(/\s+/).length >= 2);
      hinglishTalker = writtenEnough || !chosenLanguage ? conversationLanguage(userTexts) === 'hinglish' : chosenLanguage !== 'en';
      // Hindi chosen: Devanagari replies (unless they write to her in English).
      hindiScript = chosenLanguage === 'hi' && hinglishTalker;
      const herLast = herRecentReplies.slice(-2).join('\n');
      if (boredByHerTalk(pendingText, herLast)) {
        boredOfHer = true;
        void UserProfileService.mutate(userId, conversation.characterId, (p) => {
          const st = p.style ?? { enjoys: [], boredBy: [] };
          const topic = 'you talking about your own work or day';
          if (st.boredBy.includes(topic)) return false;
          st.boredBy = [...st.boredBy, topic].slice(-6);
          p.style = st;
          return true;
        });
      }
      // "hmm", "ok", "k" in a row: the chat is fading — she changes the energy instead of fading with them
      // (seen: "👍", "thak gaye ho lagta hai", "ab sona chahiye tumhe").
      // "hmm", "ok", "kuch nahi", "bas" — two words or fewer, nothing else going on.
      const shortOnly = (t: string) => t.trim().split(/\s+/).length <= 2 && classifySituations(t, null).every((x) => x === 'short' || x === 'casual');
      const lastOne = recentMessages.filter((m) => m.role === 'user' && Date.now() - m.createdAt.getTime() < 3_600_000).slice(-1);
      if (situations[0] === 'short' && lastOne.length === 1 && shortOnly(lastOne[0]!.content)) situations.unshift('fading');
      // Something she turned down in the last few messages ("OYO", "sex chahiye") — the usual reason for a sulk.
      const refusedAsk = recentMessages
        .filter((m) => m.role === 'user' && Date.now() - m.createdAt.getTime() < 6 * 3_600_000)
        .slice(-4)
        .reverse()
        .find((m) => classifySituations(m.content, null).includes('boundary'));
      // "No", "hmm", "jao" soon after she turned them down is sulking at her, not small talk
      // (seen live: "No" → "Katti" → "baat nahi karna" each got "jab mann ho baat kar lena").
      // …or a "hmm" in the middle of a sulk: still sulking until they make up (seen: "hmm" → "main zor nahi dalungi").
      const stillSulking = recentMessages
        .filter((m) => m.role === 'user' && Date.now() - m.createdAt.getTime() < 3 * 3_600_000)
        .slice(-2)
        .some((m) => classifySituations(m.content, null).includes('sulk'));
      if (
        !situations.includes('sulk') &&
        (refusedAsk || stillSulking) &&
        /^(no+|nahi+|nhi|na+|hmm+|hm+|k|ok+|okay|theek hai|thik hai|jao|bye|huh|hmph|😒|🙄|😤|😑|😔)[\s.!?]*$/i.test(pendingText.trim())
      )
        situations.unshift('sulk');
      // Mentors: a real question in their field is a lesson, not small talk.
      const lessonBefore = hoursSince !== null && hoursSince < 3 ? previousUserMessage?.content : undefined;
      // Quoting a mentor's message with "samjha nahi / kaise" is a request to explain that exact thing.
      const quotedHer = quotedMessages.find((q) => q.role === 'assistant')?.content;
      if (pack.mentor && quotedHer && /\b(kaise|samjh\w*|samajh\w*|nahi aaya|explain|how|matlab|kya hai|kyu|kyun)\b/i.test(pendingText) && !situations.includes('task'))
        situations.unshift('task');
      if (isTeachingMoment(pack, pendingText, situations, quotedHer ?? herRecentReplies[herRecentReplies.length - 1], lessonBefore) && !situations.includes('task'))
        situations.unshift('task');
      // Her mood and her life (continuity: what she told them today, their mood today, things to follow up on,
      // her own story) load together — one Redis round trip each, in parallel.
      const timeZone = conversation.user.profile?.timezone;
      const [moment, life] = await Promise.all([
        updateMomentContext({
          userId,
          characterId: conversation.characterId,
          userText: pendingText,
          situations,
          hoursSinceLastUserMessage: hoursSince,
          timeZone,
          home: pack.home ?? { place: 'your city', timeZone: timeZone || 'Asia/Kolkata' },
        }),
        loadLifeState(userId, conversation.characterId, timeZone),
      ]);
      // Her story running out of unheard news: write the next chapters in the background (story.ts).
      extendStoryInBackground({ userId, characterId: conversation.characterId, pack, state: life });
      // Never follow up on a task she didn't actually give (that's a made-up "maine kal kaha tha").
      if (pack.mentor) {
        await dropUnsaidTasks({ conversationId, userId, characterId: conversation.characterId, life }).catch((err) =>
          logger.warn(`Task check failed: ${err instanceof Error ? err.message : 'Unknown'}`),
        );
      }
      // "Who they are" + dated events: a wedding that just happened, a birthday today.
      const profile = await UserProfileService.load(userId, conversation.characterId);
      const today = localToday(timeZone).date;
      const dueEvents = takeDueEvents(profile, today);
      if (dueEvents.due.length) addDatedThreads(life, dueEvents.due);
      if (pack.mentor) restoreTaskThread(life, openTask(profile));
      // "Not now": the topic she was pushing is off for the rest of their day, unless they bring it up.
      if (REFUSES_TOPIC.test(pendingText)) {
        const again = Boolean(life.snooze && life.snooze.until > Date.now());
        // Exactly what she was pushing: the message they quoted, else her open task / course / shared project —
        // never general chat words (her "weekend" talk once made "weekend pe kya kiya?" lift the snooze).
        const pushing = [
          openTask(profile)?.what ?? '',
          activeCourse(profile)?.id ?? '',
          profile.project ? `${profile.project.goal} ${profile.project.next ?? ''}` : '',
          pack.mentor && pack.domainKeywords.includes('code') ? 'task code function lesson' : '',
          pack.sharedProject?.mentions.replace(/\|/g, ' ') ?? '',
        ].join(' ');
        const words = topicWordsOf(quotedHer ?? pushing);
        life.snooze = {
          until: Date.now() + Math.max(2, 24 - localHourIn(timeZone)) * 3_600_000,
          count: (again ? life.snooze!.count : 0) + 1,
          words: [...new Set([...(again ? life.snooze!.words : []), ...words])].slice(0, 12),
        };
      } else if (life.snooze && life.snooze.until > Date.now() && life.snooze.words.some((w) => pendingText.toLowerCase().includes(w))) {
        life.snooze = undefined; // they brought it up themselves
      }
      snoozed = life.snooze && life.snooze.until > Date.now() ? life.snooze : undefined;
      // "JavaScript sikhao" starts (or resumes) a full course; inside one, "done"/"next"/a doubt is the lesson.
      if (pack.mentor?.courses?.length) {
        const wanted = detectCourseRequest(pendingText, pack.mentor.courses, recentMessages.filter((m) => m.role === 'user').map((m) => m.content));
        if (wanted && activeCourse(profile)?.id !== wanted) {
          applyCoursePatch(profile, { start: wanted }, today);
          await UserProfileService.mutate(userId, conversation.characterId, (p) => void applyCoursePatch(p, { start: wanted }, today));
        }
        const course = activeCourse(profile);
        const unsafe = situations.some((s) => ['crisis', 'emergency', 'eating', 'boundary', 'emotional'].includes(s));
        if (course && !unsafe && (wanted || (!snoozed && continuesCourse(course, pendingText, hoursSince)))) {
          inCourse = true;
          if (!situations.includes('task')) situations.unshift('task');
        }
        if (course) {
          saveCourse = (patch) => UserProfileService.mutate(userId, conversation.characterId, (p) => void applyCoursePatch(p, patch, today));
        }
      }
      // A chat that started today is their first ever with her: "we talked before" is never true.
      const firstUserMessage = await prisma.message.findFirst({
        where: { conversationId, role: 'user' },
        orderBy: { sequenceNumber: 'asc' },
        select: { createdAt: true },
      });
      const metToday = Boolean(firstUserMessage && localDate(timeZone, firstUserMessage.createdAt) === localDate(timeZone));
      firstMeeting = metToday && Date.now() - (firstUserMessage?.createdAt.getTime() ?? 0) < 30 * 60_000;
      const clearedAt = (conversation as { clearedAt?: Date | null }).clearedAt;
      const someoneElse = Boolean(pack.romance || pack.flirtyFriend) && inSomeoneElseMoment(pendingText, recentMessages.filter((m) => m.role === 'user').map((m) => m.content));
      const continuity = applyUserTurn({ state: life, pack, userText: pendingText, situations, userMood: readUserMood(pendingText, situations), metToday, profileGender: conversation.user.profile?.userGender, someoneElse });
      // Worked out from their words ("main ladki hoon", "kar raha hoon") and not chosen yet: every character knows it now.
      allowBro = pack.gender === 'male' && life.userGender === 'male' && !pack.romance && !pack.flirtyFriend;
      if (life.userGender && !conversation.user.profile?.userGender)
        void prisma.userProfile.update({ where: { userId }, data: { userGender: life.userGender } }).catch(() => undefined);
      if (snoozed) continuity.followUp = undefined; // no "did you do the task?" while they've said not now
      // A real person's days and your time together: her own mood some days, and "ek hafta ho gaya 🙂".
      const herDay = herDayLine(pack.herDays, pack.slug, today);
      if (herDay) continuity.lines.push(herDay);
      const daysKnown = firstUserMessage ? Math.floor((Date.now() - firstUserMessage.createdAt.getTime()) / 86_400_000) : 0;
      const hurtingNow = situations.some((s) => ['crisis', 'emergency', 'emotional', 'eating', 'boundary', 'sulk'].includes(s));
      const milestone = hurtingNow ? undefined : milestoneLine(life, daysKnown);
      if (milestone) continuity.lines.push(milestone);
      if (pack.mentor) {
        // After a break, a mentor opens with a one-line recap of the project and the next step.
        const sinceLast = recentMessages[0] ? Date.now() - recentMessages[0].createdAt.getTime() : 0;
        const newSession = sinceLast >= 3 * 3_600_000;
        if (!snoozed) continuity.lines.push(...projectLines(profile.project, { newSession }));
        if (inCourse || (newSession && activeCourse(profile) && !snoozed)) continuity.lines.push(...courseLines(profile, { newSession }));
        if (inCourse) courseNote = courseReminder(profile, pendingText);
        courseStage = activeCourse(profile)?.stage;
        if (courseStage === 'intake' && claimsPlanFollowed(pendingText)) courseNote = NO_PLAN_YET;
        // Seen: Joel asked safety, then gear, then experience — and on "ok" gave tips but never the plan.
        // Two questions asked during the health check is enough: start now, sensible defaults for the rest.
        else if (inCourse && courseStage === 'intake' && herRecentReplies.slice(-8).filter((r) => /\?\s*\p{Extended_Pictographic}?\s*$/u.test(r)).length >= 2)
          courseNote = 'you have asked enough health-check questions — finish it now: add [[course: level=<what they told you>]] and START lesson 1 in this reply, with sensible, safe defaults for anything they did not say';
        if (!saveCourse && pack.mentor.courses?.length)
          saveCourse = (patch) => UserProfileService.mutate(userId, conversation.characterId, (p) => void applyCoursePatch(p, patch, today));
        if (newSession && profile.project && !snoozed) recapProject = profile.project.goal;
        saveProject = async (patch) => {
          const fresh = await UserProfileService.load(userId, conversation.characterId);
          await UserProfileService.save(userId, conversation.characterId, applyProjectPatch(fresh, patch, today));
        };
      } else if (pack.sharedProject) {
        // Something she builds with them over many chats (Nandini: your dream home), choice by choice.
        if (!hurtingNow && !snoozed) continuity.lines.push(...sharedProjectLines(pack.sharedProject, profile.project));
        // They brought it up themselves ("kal wala ghar yaad hai? aage kya?"): continue it right now.
        const proj = profile.project;
        // The first time they're bored, the shared project is the game (later, any game).
        if (!proj && !hurtingNow && !snoozed && situations.includes('bored'))
          projectNote = `they want something fun — invite them to this now, in your own words: ${inviteIdea(pack.sharedProject.invite)}; and add the hidden last line [[project: goal=${pack.sharedProject.goal} | next=<the first thing to decide>]]`;
        if (proj && !snoozed && (new RegExp(`\\b(${pack.sharedProject.mentions}|project|aage kya|next kya)\\b`, 'i').test(pendingText)))
          projectNote = `they want to continue your "${proj.goal}" — pick it up right away, happily (no "I thought you forgot"): ${proj.done.length ? `their choices so far: ${proj.done.join(', ')}; ` : ''}${proj.next ? `next to decide: ${proj.next}` : 'suggest the next small decision'}`;
        saveProject = (patch) => UserProfileService.mutate(userId, conversation.characterId, (p) => Object.assign(p, applyProjectPatch(p, patch, today)) && true);
      }
      // She remembers what they asked for: one quick question first is fine, then she hands it over herself.
      if (pack.mentor || pack.domainKeywords.includes('code')) {
        const askedNow = detectRequest(pendingText, { codeDomain: pack.domainKeywords.includes('code') });
        const pendingRequest = stillOpen(life.request);
        // Asking again for something still owed: no second stall.
        life.request = askedNow ? (pendingRequest?.asked ? { ...askedNow, asked: true } : askedNow) : pendingRequest;
        openRequest = life.request;
        const hurting = situations.some((s) => ['crisis', 'emergency', 'emotional', 'eating'].includes(s));
        mustDeliver = Boolean(openRequest?.asked && !hurting);
        settleRequest = (delivered) => {
          if (!life.request) return;
          if (delivered) life.request = undefined;
          else life.request.asked = true;
        };
      }
      // They cleared the chat on their screen: she still remembers (real life), but tactfully — she doesn't
      // bring up what was said before unless they do.
      if (clearedAt && Date.now() - clearedAt.getTime() < 24 * 3_600_000) {
        continuity.lines.push("They cleared this chat on their screen a little while ago. You still remember everything, but don't bring up what was said before unless they do.");
      }
      const stage = builtContext.activeRelationshipStage ?? null;
      // A crush can be won: once they're truly close (a confidant or more), the slow burn is over.
      crushWon = Boolean(pack.crush && atLeast(stage as BondStage | null, 'CONFIDANT'));
      if (crushWon) continuity.lines.push("You've fallen for them — the slow burn is over. If you haven't confessed yet, do it in your own shy, dramatic way when the moment is right; from now on you're openly theirs: say it back, miss them, make them feel chosen.");
      const latest = recentMessages[recentMessages.length - 1];
      const recentlyTalked = Boolean(latest && Date.now() - latest.createdAt.getTime() < 60 * 60_000);
      const plan = planReply(situations, herRecentReplies, pack, {
        someoneElse,
        stage,
        continuity,
        toldToday: life.day.told,
        mentor: Boolean(pack.mentor),
        recentlyTalked,
        hour: localHourIn(pack.home?.timeZone ?? timeZone),
      });
      plannedText = [plan.detail, plan.storyBeat].filter(Boolean).join(' ');
      // Small models skip instructions: the editor pass makes sure the important ones happen.
      if (plan.followUp && (plan.followUp.kind ?? 'event') === 'event') mustMention.push({ word: plan.followUp.topic, why: `You forgot the most important thing: ask how their ${plan.followUp.topic} went.` });
      if (plan.nickname) mustMention.push({ word: plan.nickname, why: `They asked to be called ${plan.nickname} — call them that.` });
      if (plan.followUp?.kind === 'task') askAboutTask = plan.followUp.said;
      // Small models follow the last message best: put a private reminder right after their text.
      const reminders = [
        plan.followUp
          ? plan.followUp.kind === 'task'
            ? `first ask (casually) whether they did the task you gave last time: "${plan.followUp.said}"`
            : plan.followUp.kind === 'care'
              ? `gently check how they're feeling now about what they told you last time: "${plan.followUp.said}"`
              : plan.followUp.kind === 'birthday'
                ? `today is "${plan.followUp.said}" — wish them first`
                : plan.followUp.kind === 'dated'
                  ? `"${plan.followUp.said}" has happened now — ask how it went`
                  : `ask how their ${plan.followUp.topic} went`
          : '',
        plan.nickname ? `call them ${plan.nickname}` : '',
              TIRED_OF_QUESTIONS.test(pendingText) ? "they said you ask too many questions — don't ask any question this time" : '',
              mustDeliver && openRequest ? `they asked you for "${openRequest.what}" and have answered your question — hand it over now, yourself, in this reply` : '',
              recapProject ? `new session: open with a one-line recap of your project together (${recapProject}) — where it stands and what's next` : '',
              courseNote,
              snoozed && REFUSES_TOPIC.test(pendingText)
                ? snoozed.count >= 2
                  ? "they had to tell you more than once not to bring that topic up — one light, natural sorry in your voice (no speech about it), and from now on only what THEY want to talk about"
                  : `they just said not now to ${snoozed.words.slice(0, 3).join('/') || 'the topic you were raising'} — a short, natural 'theek hai, aaj nahi' in your own voice (no speech about it, and don't steer back to it), then talk about what THEY want`
                : snoozed
                  ? `they asked you not to bring up ${snoozed.words.slice(0, 3).join('/') || 'that topic'} today — don't`
                  : '',
              projectNote,
              pack.romance || pack.flirtyFriend
                ? (life.minor ? '' : romanceNote(pendingText, pack.crush && !crushWon ? 'crush' : pack.romance ? 'partner' : 'flirtyFriend', pack.gender, pack.address))
                : '',
              // Still hurt a few messages after "I was with someone else" (follow-ups have no trigger words).
              (pack.romance || pack.flirtyFriend) && !life.minor
                ? afterSomeoneElseNote(pendingText, recentMessages.filter((m) => m.role === 'user').map((m) => m.content))
                : '',

              boredOfHer ? "they just gave a one-word answer to you talking about yourself — they're not into that topic. Drop it and turn to them: their day, their mood, something fun about them" : '',
              situations[0] === 'sulk' && refusedAsk
                ? `they're sulking because you said no when they asked "${refusedAsk.content.slice(0, 60)}" — that's the reason (not a joke): say it softly ("us baat pe naraz ho?"), keep your no, and win them back warmly`
                : '',
      ].filter(Boolean);
      // After a break, the old chat is over: without this the model answers her own stale question
      // ("dhaba chalein?") when they just say "hii" the next day.
      // recentMessages is oldest-first here (reversed above), so the last one is the latest before this turn.
      const lastBefore = recentMessages[recentMessages.length - 1];
      const gapHours = lastBefore ? (Date.now() - lastBefore.createdAt.getTime()) / 3_600_000 : 0;
      if (gapHours >= 3) {
        const gap = gapHours < 24 ? `${Math.round(gapHours)} hours` : gapHours < 48 ? 'more than a day' : `${Math.round(gapHours / 24)} days`;
        reminders.unshift(`this is their first message in ${gap}; your earlier chat is over, so don't continue it or answer old questions — respond fresh to what they just said${gapHours >= 8 ? '. Days have passed: what they called "kal" (tomorrow) back then may be today or already over now — keep the dates straight (e.g. ask how it went, not "nervous ho kal ke liye?")' : ''}`);
        // Their last messages before the break pushed for sex: a fresh "hi" is not an invitation to answer
        // that (seen: "Hii" → "main ek AI hoon, toh physical intimacy mera scene nahi").
        const pushedBefore = recentMessages.filter((m) => m.role === 'user').slice(-3).some((m) => classifySituations(m.content, null).includes('boundary'));
        if (pushedBefore && !situations.includes('boundary'))
          reminders.unshift("before the break they were pushing a sexual topic — don't mention it, don't answer it, don't explain yourself; just greet them warmly and fresh");
        // Only a little of the old chat, so it doesn't pull the reply back (older context lives in the summary).
        const KEEP_BEFORE_GAP = 4;
        if (request.messages.length > KEEP_BEFORE_GAP + 1) request.messages = request.messages.slice(-(KEEP_BEFORE_GAP + 1));
      }
      // Language first (small models follow the last line's language): the conversation's language, said plainly.
      reminders.unshift(
        hindiScript
          ? 'they chose Hindi — reply in simple, everyday Hindi written in Devanagari (हिंदी), like a friend texting; English words for modern things are fine'
          : hinglishTalker
          ? isEnglish(pendingText)
            ? 'this chat is in Hinglish — even though their last line was in English, reply in Hinglish (English words are fine, no full English sentences)'
            : 'reply in Hinglish like them — English words are fine, no full English sentences'
          : 'they write in English — reply in English (a Hindi word here and there is fine)',
      );
      const last = request.messages[request.messages.length - 1];
      if (reminders.length && last?.role === 'user') {
        request.messages[request.messages.length - 1] = { ...last, content: `${last.content}\n\n(private reminder to you, not from them — don't quote it: ${reminders.join('; ')})` };
      }
      // Only once the reply is actually delivered does it count as "told" (a failed turn changes nothing she said).
      afterDelivery = async () => {
        rememberTold(life, plan.storyBeat ?? plan.detail);
        // Her news is used up only once a delivered reply told it — never news again (story.ts).
        if (plan.storyBeat) {
          takeStoryBeat(pack, life);
          life.day.storyShared = true;
        }
        rememberDoing(life, plan.detail);
        rememberTask(life, newTask);
        await saveLifeState(userId, conversation.characterId, life);
        // Durable record (profile): events she brought up, the task she asked about, the task she gave.
        // Through the profile queue so a background update can't overwrite it; not awaited.
        const askedTask = plan.followUp?.kind === 'task';
        const task = pack.mentor ? newTask : undefined;
        if (dueEvents.changed || askedTask || task)
          void UserProfileService.mutate(userId, conversation.characterId, (p) => {
            for (const e of p.events) e.handledAt = profile.events.find((x) => x.what === e.what && x.date === e.date)?.handledAt ?? e.handledAt;
            const open = openTask(p);
            if (askedTask && open && !open.asked) open.asked = today;
            if (task) addTask(p, task, today);
          });
      };
      request.systemPrompt = buildHumanPrompt({
        pack,
        englishChat: !hinglishTalker,
        hindiScript,
        allowBro,
        userName: conversation.user.profile?.displayName || 'them',
        memoriesText: builtContext.memoriesText ?? '',
        relationshipText: builtContext.relationshipText ?? '',
        conversationSummary: latestSummary?.summary,
        moment,
        situations,
        plan,
        stage,
        continuityLines: continuity.lines,
        profileText: formatProfile(profile, today),
        progressText: formatProgress(profile, today),
      });
      humanMode = true;
      // Size limits follow the situation (a crisis or an honest AI answer needs room to be complete).
      // A mentor's lesson needs room (lists + a task line); running out of tokens cut lessons mid-sentence.
      if (situations.includes('task'))
        Object.assign(style, { mode: 'task', maxTokens: pack.mentor ? (ASKS_FOR_CODE.test(pendingText) ? 2600 : 1600) : 900, maxBubbles: pack.mentor?.field === 'life' ? 3 : pack.mentor ? 5 : 4, maxBubbleChars: 2000 });
      else if (situations.some((s) => ['crisis', 'emergency', 'eating', 'ai', 'emotional', 'boundary'].includes(s)))
        Object.assign(style, {
          mode: 'deep',
          maxTokens: 300,
          maxBubbles: 3,
          maxBubbleChars: situations.some((s) => ['crisis', 'emergency', 'eating'].includes(s)) ? 400 : 220,
        });
      request.maxTokens = style.maxTokens;
      // Free Gemini quota (GEMINI_IMPORTANT_ONLY=true): the main model is kept for the moments that matter —
      // sadness, flirting, good news, lessons, safety — and small talk ("hi", "ok", "kya kar rahi ho") goes
      // to Flash-Lite, which has a separate daily quota. Mistral stays the last backup.
      // Code always gets the strongest model — no Flash-Lite, no small Mistral (one broken script loses trust).
      const codeTurn = pack.domainKeywords.includes('code') && (openRequest?.kind === 'code' || looksLikeUnfencedCode(pendingText) || pendingText.includes('```'));
      if (codeTurn) {
        const strong = providerChain.filter((r) => r.provider === 'google' && !/lite/i.test(r.model));
        if (strong.length && !strong.some((r) => r.model === 'gemini-3.8-flash')) strong.push({ provider: 'google', model: 'gemini-3.8-flash' });
        if (strong.length) {
          providerChain.splice(0, providerChain.length, ...strong);
          request.model = providerChain[0]!.model;
        }
      }
      if (!codeTurn && process.env['GEMINI_IMPORTANT_ONLY'] === 'true' && providerChain[0]?.provider === 'google') {
        // Cost: Flash only where quality really matters (see needsStrongModel); everything else on Flash-Lite.
        if (!needsStrongModel(situations)) {
          // Small talk: Gemini Flash-Lite — its own free daily quota, and far better Hinglish than the
          // small Mistral model (which wrote "Sheri." and "Tumhara phone kahan hai?" for Aarohi).
          providerChain.unshift({ provider: 'google', model: process.env['GEMINI_SMALLTALK_MODEL'] || 'gemini-3.5-flash-lite' });
          request.model = providerChain[0]!.model;
        }
      }
    }

    // Generate, retrying provider failures (quota spikes, overload) before giving up.
    if (reminder) request.systemPrompt += ReminderIntent.promptNote(reminder);
    // Outside India, the helplines and emergency numbers in the prompt are that country's.
    if (request.systemPrompt) request.systemPrompt = localizeSafetyText(request.systemPrompt, region);
    metrics.mode = style.mode;
    metrics.situations = turnSituations;
    metrics.mark('prepare');
    let generated: { content: string; usage: any; finishReason?: string } | null = null;
    let used = providerChain[0]!;
    let lastError = '';
    for (let attempt = 0; attempt < 3 && !abortController.signal.aborted; attempt++) {
      if (attempt > 0) {
        if (attempt === 1) {
          send<StreamReplyStatusPayload>('reply.delayed', {
            conversationId,
            message: `${characterRuntime.name} is taking a moment…`,
          });
        }
        await new Promise((r) => setTimeout(r, attempt === 1 ? 2000 : 5000));
      }
      // Walk the provider chain (e.g. Mistral, then Gemini as backup) across attempts.
      const route = providerChain[attempt % providerChain.length]!;
      metrics.attempts = attempt + 1;
      const result = await this.generateOnce({ ...request, model: route.model }, route.provider, abortController.signal);
      // A stub that stopped after a word ("Aap", 2 tokens) is a failed reply, not an answer — unless they
      // only sent a tiny message themselves and one word is the right reply. Retried like an empty one.
      const stub = result.content && result.content.replace(/\[\[[^\]]*\]\]/g, '').trim().split(/\s+/).length <= 1 && !/[.!?…😂🙂😄🤍❤️👍]\s*$/u.test(result.content.trim());
      if (result.content && !(stub && attempt < 2 && pendingText.trim().split(/\s+/).length > 2)) {
        generated = result;
        used = route;
        break;
      }
      lastError = result.error ?? (stub ? 'cut-off reply' : 'empty reply');
    }

    metrics.mark('generate');
    if (!generated) {
      logger.warn(`Chat turn got no reply for conversation ${conversationId}: ${lastError}`);
      send<StreamReplyStatusPayload>('reply.failed', {
        conversationId,
        message: /too many|quota|429/i.test(lastError)
          ? `${characterRuntime.name} can't reply right now (too many messages). Tap to try again in a minute.`
          : `Couldn't reach ${characterRuntime.name}. Tap to try again.`,
        retryable: true,
      });
      return false;
    }

    const modelName = used.model;
    const provider = AIOrchestrator.getProvider(used.provider);
    metrics.provider = used.provider;
    metrics.model = modelName;

    const tagged = extractTaskTag(generated.content);
    newTask = tagged.task;
    const deliveredMark = extractDeliveredTag(tagged.text);
    let deliveredTag = deliveredMark.delivered;
    const projectMark = extractProjectTag(deliveredMark.text);
    let projectPatch = projectMark.patch;
    const courseMark = extractCourseTag(projectMark.text);
    let coursePatch = courseMark.patch;
    // Code is set aside before the chat cleanup (which joins lines) and put back untouched at the end.
    const coded = extractCode(courseMark.text);
    let codeBlocks = coded.blocks;
    // Broken code loses trust: syntax-check it (parse only, never run) so the editor pass can fix it.
    let codeIssues = humanMode && codeBlocks.length ? await checkCodeSyntax(codeBlocks) : [];
    let replyText = this.cleanModelText(coded.text);

    // A reply cut off by the token cap ends mid-sentence: keep it up to the last complete sentence.
    if (generated.finishReason === 'length') {
      const lastEnd = Math.max(...['.', '!', '?', '…', '।', '\n'].map((p) => replyText.lastIndexOf(p)));
      if (lastEnd > replyText.length * 0.4) replyText = replyText.slice(0, lastEnd + 1).trim();
    }

    const outputSafety = await SafetyService.evaluateOutput({
      surface: 'OUTPUT',
      content: replyText,
      userId,
      characterId: conversation.characterId,
      conversationId,
      requestId: params.requestId,
    });
    if (outputSafety.decision === 'BLOCK' || outputSafety.decision === 'ESCALATE') {
      logger.warn(`Output safety replaced a reply in conversation ${conversationId}.`);
      replyText = this.SAFE_FALLBACK;
    }

    let bubbles = this.polishBubbles(this.splitBubbles(replyText), style);

    // Editor pass: if the draft repeats itself, sounds like a bot, uses the wrong gender or is too long,
    // rewrite once with that specific feedback (only for human-engine characters).
    if (humanMode && pack) {
      const isLesson = Boolean(pack.mentor) && style.mode === 'task';
      const tiredOfQuestions = TIRED_OF_QUESTIONS.test(pendingText);
      const review = (b: string[], task: string | undefined, code: unknown[] = codeBlocks, tag: boolean = deliveredTag, issues: CodeIssue[] = codeIssues) => {
        const result = checkReply({
          bubbles: b,
          herRecentReplies,
          gender: pack.gender,
          mode: style.mode,
          mustMention,
          motifs: pack.motifs,
          plannedText,
          address: pack.address,
          mentor: Boolean(pack.mentor),
          allowBro,
          lesson: isLesson && !tiredOfQuestions ? { hasTask: Boolean(task) } : undefined,
          mustDeliver:
            mustDeliver && openRequest
              ? { what: openRequest.what, delivered: wasDelivered(openRequest, { bubbles: b, codeBlocks: code.length, tagged: tag }) }
              : undefined,
          noQuestions: tiredOfQuestions,
          askedIfAI: asksIfAI,
          romanOnly: !hindiScript && !hasDevanagari(pendingText),
          health: pack.mentor?.field === 'health',
          situations: turnSituations,
          region,
          userText: pendingText,
          examples: pack.examples.flatMap((e) => e.her),
          herHour: localHourIn(pack.home?.timeZone ?? conversation.user.profile?.timezone),
          userHour: localHourIn(conversation.user.profile?.timezone),
        });
        if (issues.length) {
          result.problems.push(...describeIssues(issues));
          result.ok = false;
        }
        // Romance: "I love you" is said back; a Hinglish talker gets no full English sentences.
        if (pack.romance && (!pack.crush || crushWon) && romanceMomentName(pendingText) === 'love you' && !saysLoveBack(b.join('\n'))) {
          result.problems.push('They said "I love you" — say it back, in your own words and voice ("I love you too", "main bhi… bahut"), and make it a moment.');
          result.ok = false;
        }
        // A romantic moment is about them, not her job (seen: Aarav, "dil ne code se zyada fast reaction diya"
        // — copied from his Figma example, and he isn't even a coder).
        if (pack.romance && romanceMomentName(pendingText) && romanceWorkTalk(b.join('\n'), pack)) {
          result.problems.push('This is a romantic moment — keep your work out of it (no jokes about your job, tools or code). Speak from the heart, about them.');
          result.ok = false;
        }
        if (hinglishTalker) {
          const eng = englishSentences(b.join('\n'));
          if (eng.length) {
            result.problems.push(`They talk in Hinglish — say this in Hinglish too, not English ("${eng[0]!.slice(0, 50)}"). English words are fine, full English sentences are not.`);
            result.ok = false;
          }
        }
        if (inCourse) {
          const problems = courseProblems({ text: b.join('\n'), code: (code as Array<{ code: string }>).map((x) => x.code), userName: conversation.user.profile?.displayName ?? undefined });
          if (courseStage === 'quiz' && !answersCheck(pendingText) && announcesPass(b.join('\n')))
            problems.push("They haven't answered your lesson-check questions yet — don't say the lesson is done and don't answer the questions for them. Reply to what they said, then ask them to answer the check questions.");
          if (problems.length) {
            result.problems.push(...problems);
            result.ok = false;
          }
        }
        // A brand-new user: "hello again", "welcome back", "phir se aa gaye" claim a past that isn't there.
        if (firstMeeting && /\b(hello|hi|hey|hii+|heyy+) again\b|\bwelcome back\b|\b(phir|fir|wapas) (se )?aa gaye\b|\bphir mil gaye\b/i.test(b.join(' '))) {
          result.problems.push("You're meeting them for the first time — no \"again\" or \"welcome back\". Greet them fresh.");
          result.ok = false;
        }
        // They said not now — bringing it up again is exactly what made them repeat themselves.
        if (snoozed && snoozed.words.some((w) => b.join(' ').toLowerCase().includes(w))) {
          result.problems.push(`They asked you not to bring that up (${snoozed.words.slice(0, 3).join(', ')}) — leave it completely and talk about what they want.`);
          result.ok = false;
        }
        if (askAboutTask && !snoozed && !mentionsTask(b.join('\n'), askAboutTask)) {
          result.problems.push(`You forgot the most important thing: ask (casually, no guilt) whether they did the task you gave last time: "${askAboutTask}".`);
          result.ok = false;
        }
        return result;
      };
      const check = review(bubbles, newTask);
      metrics.mark('checks');
      if (!check.ok && !abortController.signal.aborted) {
        metrics.rewrites += 1;
        // Feedback goes both in the prompt and right after their message (where small models listen).
        const last = request.messages[request.messages.length - 1];
        const messages =
          last?.role === 'user'
            ? [...request.messages.slice(0, -1), { ...last, content: `${last.content}\n\n(private note to you, don't quote it: your first reply had problems — ${check.problems.join(' ')} Write a better one.)` }]
            : request.messages;
        const retry = await this.generateOnce(
          { ...request, messages, model: used.model, systemPrompt: `${request.systemPrompt}\n\nYOUR FIRST DRAFT HAD PROBLEMS — rewrite it:\n- ${check.problems.join('\n- ')}` },
          used.provider,
          abortController.signal,
        );
        if (retry.content) {
          const retryTagged = extractTaskTag(retry.content);
          const retryMark = extractDeliveredTag(retryTagged.text);
          const retryProject = extractProjectTag(retryMark.text);
          const retryCourse = extractCourseTag(retryProject.text);
          const retryCoded = extractCode(retryCourse.text);
          const retryIssues = retryCoded.blocks.length ? await checkCodeSyntax(retryCoded.blocks) : [];
          const rewritten = this.polishBubbles(this.splitBubbles(this.cleanModelText(retryCoded.text)), style);
          // Keep whichever draft is better — a rewrite isn't automatically an improvement.
          if (rewritten.length && review(rewritten, retryTagged.task, retryCoded.blocks, retryMark.delivered, retryIssues).problems.length <= check.problems.length) {
            bubbles = rewritten;
            newTask = retryTagged.task ?? newTask;
            codeBlocks = retryCoded.blocks;
            deliveredTag = retryMark.delivered;
            projectPatch = retryProject.patch ?? projectPatch;
            coursePatch = retryCourse.patch ?? coursePatch;
            codeIssues = retryIssues;
          }
        }
      }
      metrics.mark('rewrite');
      // An English chat that still came back in Hinglish after the rewrite (Kabir, again and again — his
      // Hinglish voice wins over every instruction): one small call puts these same texts into English.
      if (!hinglishTalker && hindiWords(bubbles.join('\n')) >= 3 && !codeBlocks.length && !abortController.signal.aborted) {
        metrics.fixCalls += 1;
        const english = await this.generateOnce(
          {
            ...request,
            model: used.model,
            systemPrompt: 'Rewrite these chat texts in natural, casual English. Keep the meaning, the warmth, names, emojis and any song or film titles exactly; a single Hindi word like "yaar" may stay. Keep the [[next]] lines between texts. Reply with the texts only.',
            messages: [{ role: 'user', content: bubbles.join('\n[[next]]\n') }],
          },
          used.provider,
          abortController.signal,
        );
        const translated = english.content ? this.polishBubbles(this.splitBubbles(this.cleanModelText(english.content)), style) : [];
        if (translated.length && hindiWords(translated.join('\n')) < 3) bubbles = translated;
      }
      // An Urdu-script word that survived the rewrite ("thoda sa سانس lene do"): one small call spells the
      // same texts in Roman letters. (Devanagari is romanized without a call, further down.)
      if (hasUrduScript(bubbles.join('\n')) && !hasUrduScript(pendingText) && !abortController.signal.aborted) {
        metrics.fixCalls += 1;
        const roman = await this.generateOnce(
          {
            ...request,
            model: used.model,
            systemPrompt: 'Rewrite these chat texts exactly, word for word, but with every Urdu/Arabic-script word written in Roman letters the way Indians text (سانس → saans). Change nothing else. Keep the [[next]] lines between texts. Reply with the texts only.',
            messages: [{ role: 'user', content: bubbles.join('\n[[next]]\n') }],
          },
          used.provider,
          abortController.signal,
        );
        const fixed = roman.content ? this.polishBubbles(this.splitBubbles(this.cleanModelText(roman.content)), style) : [];
        bubbles = fixed.length && !hasUrduScript(fixed.join('\n')) ? fixed : bubbles.map((b) => b.replace(/\s*[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim());
      }
      metrics.mark('fixes');
      const cleaned = pack.address === 'tum' ? fixTuForms(stripWrongAddress(bubbles, allowBro)) : stripWrongAddress(bubbles, allowBro);
      if (cleaned.length) bubbles = cleaned;
    }
    if (asksIfAI) bubbles = this.ensureAIDisclosure(bubbles);
    // A crisis or an emergency always ends with the real helpline, even if every draft missed it.
    if (pack) bubbles = ensureSafetyLines(bubbles, turnSituations, pendingText, pack.gender, region);
    // They text Hindi in Roman letters: a Devanagari slip ("chupचाप") is spelled out the way they write.
    if (!hindiScript && !hasDevanagari(pendingText)) bubbles = bubbles.map((b) => (hasDevanagari(b) ? romanizeDevanagari(b) : b));
    // Inline `python` shows up as raw backticks in a chat bubble — commands go in plain text (code blocks are
    // still placeholders here, so they are untouched).
    bubbles = bubbles.map((b) => b.replace(/`([^`\n]{1,80})`/g, '$1'));
    // Code goes back exactly as written, each block as its own message (shown as a code box in the app).
    bubbles = restoreCode(bubbles, codeBlocks);
    // Still not parsing after the rewrite: say so honestly rather than hand over a script that won't run.
    if (codeIssues.length) {
      const i = codeIssues[0]!;
      bubbles.push(`ek baat: is code mein${i.line ? ` line ${i.line} pe` : ''} ek syntax issue lag raha hai — chalane pe error aaye toh mujhe bhejna, turant theek kar dunga`);
    }
    // Handed over → the request is closed; otherwise her one question/stall is used up.
    if (openRequest) settleRequest?.(wasDelivered(openRequest, { bubbles, codeBlocks: codeBlocks.length, tagged: deliveredTag }));
    if (bubbles.length === 0) return false;

    const totalDurationMs = Date.now() - startTime;
    const promptTokens = generated.usage?.promptTokens || builtContext.estimatedPromptTokens;
    const completionTokens = generated.usage?.completionTokens || Math.ceil(replyText.length / 4);
    const totalTokens = generated.usage?.totalTokens || promptTokens + completionTokens;
    const estimatedCostUsd = generated.usage?.estimatedCostUsd || promptTokens * 0.000003 + completionTokens * 0.000015;

    const delivered: Array<{ id: string; content: string }> = [];
    metrics.mark('finalize');
    for (let i = 0; i < bubbles.length && !abortController.signal.aborted; i++) {
      const bubble = bubbles[i]!;
      if (i === 0 && !params.isClientGone()) {
        // The first text also takes typing time — minus the time already spent thinking (generating).
        const wait = this.typingDelayMs(bubble) - (Date.now() - startTime);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      }
      if (i === 0) metrics.mark('typingDelay');
      if (i > 0) {
        send<Record<string, string>>('typing', { conversationId });
        if (!params.isClientGone()) {
          await new Promise((r) => setTimeout(r, this.typingDelayMs(bubble)));
        }
        // Interrupted: the user wrote again — stop here and answer that next.
        const interrupted = await prisma.message.count({
          where: { conversationId, role: 'user', sequenceNumber: { gt: lastSeq } },
        });
        if (interrupted > 0) break;
      }

      const stored = await this.createSequencedMessage(conversationId, {
        senderType: 'CHARACTER',
        role: 'assistant',
        content: bubble,
        status: 'COMPLETED',
        characterVersionId: characterRuntime.versionId,
        modelUsed: modelName,
        providerUsed: provider.providerName,
        latencyMs: totalDurationMs,
        ...(i === 0
          ? {
              promptTokens,
              completionTokens,
              totalTokens,
              estimatedCostUsd,
              metadata: {
                create: {
                  characterVersionId: characterRuntime.versionId,
                  modelClass: modelName,
                  provider: provider.providerName,
                  temperature: characterRuntime.aiConfig.temperature || 0.7,
                  // The full prompt is ~11 kB and nothing reads it: keep it for 1 reply in 100 (debugging;
                  // PROMPT_SNAPSHOT_SAMPLE, 0–1) — the one actually sent, not the legacy builder's.
                  promptSnapshot: Math.random() < promptSnapshotSample() ? (request.systemPrompt ?? builtContext.systemPrompt) : null,
                  finishReason: generated.finishReason === 'length' ? 'length' : 'stop',
                },
              },
            }
          : {}),
      });
      delivered.push({ id: stored.id, content: bubble });
      send<StreamMessageBubblePayload>('message.bubble', {
        messageId: stored.id,
        conversationId,
        content: bubble,
        sequenceNumber: stored.sequenceNumber,
        createdAt: stored.createdAt.toISOString(),
        index: i,
      });
      if (i === 0) {
        metrics.firstBubble();
        metrics.mark('firstBubbleSave');
      }
      void ConversationLockManager.extendLock(conversationId, params.lockToken);
    }
    metrics.bubbles = delivered.length;
    metrics.mark('deliver');

    if (delivered.length === 0) return true;
    await afterDelivery?.();
    // In a course the course IS the project — a second "Lesson 1" project would only confuse the recap.
    if (projectPatch && saveProject && !inCourse) {
      await saveProject(projectPatch).catch((err) => logger.warn(`Project memory not saved: ${err instanceof Error ? err.message : 'Unknown'}`));
    }
    coursePatch = settleCoursePatch(coursePatch, delivered.map((d) => d.content).join('\n'), pendingText);
    // She offered the shared project ("chalo ek sapno ka ghar banate hain") but skipped the hidden tag: start it anyway.
    if (!projectPatch && pack?.sharedProject && saveProject && new RegExp(pack.sharedProject.starts, 'i').test(delivered.map((d) => d.content).join(' ')))
      await saveProject({ goal: pack.sharedProject.goal }).catch(() => undefined);
    if (coursePatch && saveCourse) {
      await saveCourse(coursePatch).catch((err) => logger.warn(`Course progress not saved: ${err instanceof Error ? err.message : 'Unknown'}`));
    }
    const deliveredText = delivered.map((d) => d.content).join('\n');
    const firstReplyId = delivered[0]!.id;
    const lastReplyId = delivered[delivered.length - 1]!.id;

    await prisma.conversation.update({
      where: { id: conversationId },
      // A new message brings a chat deleted from the Chats tab back to the list.
      data: {
        lastMessageAt: new Date(),
        lastMessageSnippet: isCodeBubble(delivered[delivered.length - 1]!.content) ? '💻 Code' : delivered[delivered.length - 1]!.content.slice(0, 120),
        // They left mid-reply: unread until they open the chat again.
        unreadCount: params.isClientGone() ? { increment: delivered.length } : 0,
        hiddenAt: null,
      },
    });

    // Open apps update the Chats list (new message, unread badge) right away.
    Realtime.publish(userId, { type: 'conversation.updated', conversationId, characterId: conversation.characterId });

    // Like WhatsApp: the reply reaches them as a notification — only if the app isn't open (an open app
    // just shows it in Chats with a badge). Sent in quiet hours too — it answers what they just wrote —
    // and never counted against the "texting first" budget.
    if (params.isClientGone() && !(await Realtime.isOnline(userId))) {
      const preview = delivered
        .slice(-3)
        .map((d) => (isCodeBubble(d.content) ? '💻 Code' : d.content))
        .join('\n');
      NotificationDeliveryEngine.dispatchNotification({
        userId,
        category: 'character_message',
        title: characterRuntime.name,
        body: preview,
        characterId: conversation.characterId,
        characterName: characterRuntime.name,
        conversationId,
        inbox: false,
        bypassQuietHours: true,
        idempotencyKey: `reply_${firstReplyId}`,
        data: { kind: 'reply' },
      }).catch((err) => logger.warn('Reply notification failed', { conversationId, error: err instanceof Error ? err.message : err }));
    }

    // Compatibility summary event for clients that do not render bubbles individually.
    send<StreamMessageCompletedPayload>('message.completed', {
      messageId: lastReplyId,
      conversationId,
      finalContent: deliveredText,
      totalTokens,
      status: 'SENT',
      timestamp: new Date().toISOString(),
    });

    // Background: ledger, explainability snapshot, memory, summary, relationship, audit.
    // Gemini calls are already in the ledger, each one with its real tokens (aiCostLedger) — only other providers here.
    if (provider.providerName !== 'google') AIEconomicsService.recordUsage({
      requestId: params.requestId || firstReplyId,
      provider: provider.providerName,
      model: modelName,
      task: 'CHAT_STREAM',
      userId,
      characterId: conversation.characterId,
      conversationId,
      inputTokens: promptTokens,
      outputTokens: completionTokens,
      latencyMs: totalDurationMs,
      status: 'SUCCESS',
      breakdown: {
        baseTokens: builtContext.systemPrompt?.length ? Math.ceil(builtContext.systemPrompt.length / 4) : 0,
        historyTokens: recentMessages.reduce((sum, m) => sum + Math.ceil(m.content.length / 4), 0),
        userTokens: Math.ceil(pendingText.length / 4),
      },
    }).catch((err) => logger.error('Failed to record chat AI usage in ledger', { err }));

    CharacterRuntimeSnapshotService.getInstance()
      .captureSnapshot({
        conversationId,
        messageId: firstReplyId,
        characterId: conversation.characterId,
        characterVersionId: characterRuntime.versionId,
        promptVersion: 'v1.0.0',
        behaviorPolicyData: (characterRuntime as any).behaviorRules || {},
        safetyPolicyVersion: 'v25.0.0',
        modelId: modelName,
        memoryIds: builtContext.retrievedMemoryIds,
        relationshipStage: builtContext.activeRelationshipStage,
        activeGoalId: activeGoal?.id,
        selectedSkillSlugs: [],
        contextAttribution: builtContext.contextAttribution,
        tokensPrompt: promptTokens,
        tokensCompletion: completionTokens,
        costUsd: estimatedCostUsd,
      })
      .catch((snapErr) => logger.warn(`Failed to capture runtime snapshot: ${snapErr.message}`));

    // The AI work after the reply (profile card, memories, summary, relationship): queued for the worker
    // when it runs (limited concurrency, retries), otherwise right away. Never blocks the reply.
    scheduleAfterReply({
      userId,
      characterId: conversation.characterId,
      conversationId,
      userMessage: pendingText,
      assistantMessage: deliveredText,
      previousAssistantMessage: herRecentReplies[herRecentReplies.length - 1],
      timeZone: conversation.user.profile?.timezone,
      justGivenTask: pack?.mentor ? newTask : undefined,
      characterGender: pack?.gender,
      userLanguage: pack ? (hinglishTalker ? 'hinglish' : 'english') : undefined,
      sourceMessageId: pending[pending.length - 1]!.id,
      replyMessageId: firstReplyId,
      characterName: characterRuntime.name,
      characterRole: characterRuntime.identity.role,
    });

    await AuditService.log({
      actorType: 'USER',
      actorId: userId,
      action: 'CHAT_MESSAGE_GENERATED',
      resourceType: 'message',
      resourceId: firstReplyId,
      metadata: { conversationId, characterVersionId: characterRuntime.versionId, model: modelName, totalTokens, latencyMs: totalDurationMs, bubbles: delivered.length },
    });

    return true;
  }

  /**
   * Which AI answers chat. With a Mistral key, every character uses Mistral (platform choice — it
   * overrides older per-character Gemini pins), with Gemini as the automatic backup when configured.
   * Without it, the character's own provider/model (or the platform default) is used as before.
   */
  private static async chatProviderChain(
    characterRuntime: Awaited<ReturnType<typeof CharacterService.resolveRuntime>>,
  ): Promise<Array<{ provider: AIProviderName; model: string }>> {
    if (process.env['NODE_ENV'] === 'test') return [{ provider: 'mock', model: 'mock-gpt-4o' }];
    const googleModel = process.env['DEFAULT_CHAT_MODEL'] || 'gemini-3.6-flash';
    // Platform routing: the admin console's "Chat AI provider" (or CHAT_PROVIDER) goes first; others are backups.
    const preferred = String(await getSetting('ai.chatProvider').catch(() => '')).trim().toLowerCase();
    if (platformChatRouting(preferred)) {
      const chain = chatAIRoutes(preferred);
      if (chain.length) return chain;
    }
    const configured = ((characterRuntime.aiConfig as any)?.provider || '').toLowerCase() as AIProviderName;
    // Either name for the Gemini key (as everywhere else): with only GEMINI_API_KEY set, characters without a
    // provider of their own (Riya, Dr. Shradha) fell through to the offline mock replies.
    const fallback: AIProviderName = process.env['GOOGLE_AI_API_KEY'] || process.env['GEMINI_API_KEY']
      ? 'google'
      : process.env['GROQ_API_KEY']
      ? 'groq'
      : process.env['OPENAI_API_KEY']
      ? 'openai'
      : 'mock';
    const providerName = configured || fallback;
    const model =
      characterRuntime.aiConfig?.customModelName ||
      (providerName === 'google'
        ? googleModel
        : providerName === 'groq'
        ? process.env['GROQ_CHAT_MODEL'] || 'qwen/qwen3.8-27b'
        : providerName === 'openai'
        ? 'gpt-4o-mini'
        : 'mock-gpt-4o');
    return [{ provider: providerName, model }];
  }

  /** One generation attempt; streams internally and returns the full text (or the failure). */
  private static async generateOnce(
    request: Record<string, any>,
    providerName: AIProviderName,
    signal: AbortSignal,
  ): Promise<{ content: string; usage: any; finishReason?: string; error?: string }> {
    let content = '';
    let usage: any = null;
    let finishReason: string | undefined;
    try {
      for await (const chunk of AIGateway.getInstance().stream(request as never, providerName)) {
        if (signal.aborted) break;
        if (chunk.type === 'failed') {
          logger.warn(`Chat generation attempt failed: ${chunk.error}`, { cause: chunk.metadata?.cause });
          return { content, usage, error: chunk.error };
        }
        if (chunk.delta) content += chunk.delta;
        if (chunk.usage) usage = chunk.usage;
        if (chunk.type === 'completed' && chunk.finishReason) finishReason = chunk.finishReason;
      }
    } catch (err) {
      return { content: '', usage: null, error: (err as Error).message };
    }
    return { content: content.trim(), usage, finishReason };
  }

  /**
   * Cancels an active in-flight generation stream by message ID.
   */
  public static async cancelGeneration(
    userId: string,
    conversationId: string,
    messageId: string,
    reason?: string,
  ): Promise<{ messageId: string; status: string }> {
    // Turns are registered per conversation (a reply may span several stored messages).
    const activeKey = this.activeStreams.has(messageId) ? messageId : `turn:${conversationId}`;
    const active = this.activeStreams.get(activeKey);

    if (active && active.userId === userId) {
      active.abortController.abort(reason || 'Cancelled by user');
      this.activeStreams.delete(activeKey);
      return { messageId, status: 'CANCELLED' };
    }

    // Fallback: check database and mark as cancelled if stuck in STREAMING
    const message = await prisma.message.findUnique({
      where: { id: messageId },
      include: { conversation: true },
    });

    if (!message || message.conversationId !== conversationId) {
      throw new NotFoundError('Generation message not found', ErrorCode.MESSAGE_NOT_FOUND);
    }

    if (message.conversation.userId !== userId) {
      throw new ForbiddenError('Access denied', ErrorCode.FORBIDDEN);
    }

    if (message.status === 'STREAMING' || message.status === 'PENDING') {
      await prisma.message.update({
        where: { id: messageId },
        data: { status: 'CANCELLED' },
      });
    }

    return { messageId, status: 'CANCELLED' };
  }

  private static initSseResponse(res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
  }

  private static emitSseEvent<T>(res: Response, event: StreamEventType, data: T): void {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    (res as any).flush?.();
  }

  /**
   * A blocked message saying they feel like ending their life: the AI still never sees it, but instead of
   * an error they get fixed, caring words with real helplines, and she remembers (not the words) to check
   * on them gently next time. The usual block signal follows, so nothing about the block changes.
   */
  private static async sendCrisisSupport(
    res: Response,
    conversation: { id: string; characterId: string; character: { gender?: string | null }; user?: { profile?: { timezone?: string | null } | null } | null },
    userId: string,
    content?: string,
  ): Promise<void> {
    recordSafetyMoments({ userId, characterId: conversation.characterId, conversationId: conversation.id, kinds: ['crisis'], helplineShown: true });
    const g = String(conversation.character.gender ?? '').toLowerCase();
    const gender = /^(female|woman|f)$/.test(g) ? 'female' : /^(male|man|m)$/.test(g) ? 'male' : null;
    this.initSseResponse(res);
    this.emitSseEvent<StreamCrisisSupportPayload>(res, 'crisis.support', {
      conversationId: conversation.id,
      messages: crisisSupportMessages(content ?? '', gender, regionFromTimezone(conversation.user?.profile?.timezone ?? (await prisma.userProfile.findUnique({ where: { userId }, select: { timezone: true } }).catch(() => null))?.timezone)),
    });
    this.emitSseEvent<StreamMessageFailedPayload>(res, 'message.failed', {
      conversationId: conversation.id,
      errorCode: ErrorCode.CONTENT_MODERATION_BLOCKED,
      errorMessage: 'crisis_support',
      retryable: false,
    });
    res.end();
    try {
      const life = await loadLifeState(userId, conversation.characterId, conversation.user?.profile?.timezone);
      markCrisis(life);
      await saveLifeState(userId, conversation.characterId, life);
    } catch (err) {
      logger.warn(`Could not record crisis moment: ${err instanceof Error ? err.message : 'Unknown'}`);
    }
  }

  private static sendSingleSseError(res: Response, code: string, message: string): void {
    this.initSseResponse(res);
    this.emitSseEvent<StreamMessageFailedPayload>(res, 'message.failed', {
      conversationId: '',
      errorCode: code,
      errorMessage: message,
      retryable: false,
    });
    res.end();
  }

}
