import { PLAY_CATALOG, playAccountId } from '../providers/GooglePlayBillingProvider.js';
import { prisma } from '../../../infrastructure/database/prisma.js';
import {
  PurchaseVerificationRequest,
  PurchaseVerificationResponse,
  RestorePurchasesResponse,
  BillingProviderType,
  BillingSubscription,
} from '@ai-companion/types';
import { BadRequestError, NotFoundError } from '../../../shared/errors/AppError.js';
import { ErrorCode } from '@ai-companion/config';
import { BillingProviderFactory } from '../providers/BillingProviderFactory.js';
import { EntitlementService } from '../entitlements/EntitlementService.js';
import { consumeProduct } from '../providers/googlePlayApi.js';
import { CreditWalletService } from '../credits/CreditWalletService.js';
import { logger } from '../../../config/logger.js';
import { Realtime } from '../../../infrastructure/realtime/realtime.js';

export class PurchaseService {
  /**
   * Server-side receipt verification and subscription entitlement activation.
   * The same purchase sent twice at the same moment (double tap, app + restore): the database's unique
   * transaction id stops the second insert, and the second request then answers like a repeat (audit L-6).
   */
  public static async verifyPurchase(
    userId: string,
    request: PurchaseVerificationRequest
  ): Promise<PurchaseVerificationResponse> {
    try {
      return await this.verifyPurchaseOnce(userId, request);
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') return this.verifyPurchaseOnce(userId, request);
      throw err;
    }
  }

  private static async verifyPurchaseOnce(
    userId: string,
    request: PurchaseVerificationRequest
  ): Promise<PurchaseVerificationResponse> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundError(`User '${userId}' not found`);
    }

    // 1. Idempotency Check: check if provider transaction ID or idempotency key already processed
    // Only a purchase that went through counts (a failed attempt, e.g. a Google API blip, must not block a retry).
    const existingTransaction = await prisma.purchaseTransaction.findFirst({
      where: {
        status: { not: 'FAILED' },
        OR: [
          { providerTransactionId: request.transactionId },
          ...(request.idempotencyKey ? [{ idempotencyKey: request.idempotencyKey }] : []),
        ],
      },
      include: {
        subscription: {
          include: { plan: true },
        },
      },
    });

    // A purchase recorded for another account is never this user's (and its details aren't shown to them).
    if (existingTransaction && existingTransaction.userId !== userId) {
      throw new BadRequestError('This purchase belongs to a different account.', ErrorCode.PURCHASE_VERIFICATION_FAILED);
    }

    if (existingTransaction) {
      logger.info(`Transaction ${request.transactionId} already processed for user ${userId}`);
      await this.finishPlayPack(userId, request, existingTransaction);
      const effective = await EntitlementService.getEffectiveEntitlements(userId);
      return {
        success: true,
        status: 'ALREADY_PROCESSED',
        subscription: existingTransaction.subscription
          ? this.mapSubscription(existingTransaction.subscription)
          : null,
        entitlements: effective.activeEntitlementsList,
        message: 'Transaction has already been verified and processed.',
      };
    }

    // 2. Delegate to provider adapter
    const provider = BillingProviderFactory.getProvider(request.provider);
    const verified = await provider.verifyPurchase({
      receiptData: request.receiptData,
      productId: request.productId,
      transactionId: request.transactionId,
      planCode: request.planCode,
      currency: request.currency,
      priceAmountMinorUnits: request.priceAmountMinorUnits,
    });

    if (!verified.isValid) {
      // Record failed transaction for auditing
      await prisma.purchaseTransaction.create({
        data: {
          userId,
          provider: request.provider.toUpperCase() as any,
          // Its own id, so a later successful check of the same purchase can still be recorded.
          providerTransactionId: `failed_${request.transactionId}_${Date.now().toString(36)}`,
          productId: request.productId,
          amountMinorUnits: request.priceAmountMinorUnits || 0,
          currency: (request.currency || 'USD') as any,
          status: 'FAILED',
          rawReceiptData: request.receiptData,
          metadata: { ...(verified.rawPayload as object), attemptedTransactionId: request.transactionId } as any,
        },
      }).catch((err) => logger.warn('Failed to record failed transaction:', err));

      throw new BadRequestError(
        verified.errorMessage || 'Purchase verification failed with provider',
        ErrorCode.PURCHASE_VERIFICATION_FAILED
      );
    }

    // Google Play: the purchase must belong to this account (the app sends playAccountId(userId) to Play).
    const claimedBy = (verified.rawPayload as { obfuscatedAccountId?: string }).obfuscatedAccountId;
    // Google Play: the purchase must belong to this account (the app sends playAccountId(userId) to Play). A
    // purchase without that id can't be matched to anyone, so it isn't granted to whoever sends its token (audit M-3).
    if (request.provider === 'google' && claimedBy !== playAccountId(userId)) {
      throw new BadRequestError(
        claimedBy ? 'This purchase belongs to a different account.' : "This purchase can't be matched to your account — contact support with your Google Play order number.",
        ErrorCode.PURCHASE_VERIFICATION_FAILED,
      );
    }

    // Google gives each purchase an order id; that's what is stored. A purchase checked again (restore, retry,
    // a second tap) was looked up by its token above — look it up by the verified id too before recording it.
    const recorded = await prisma.purchaseTransaction.findFirst({
      where: { providerTransactionId: verified.providerTransactionId, status: { not: 'FAILED' } },
      include: { subscription: { include: { plan: true } } },
    });
    if (recorded) {
      if (recorded.userId !== userId) {
        throw new BadRequestError('This purchase belongs to a different account.', ErrorCode.PURCHASE_VERIFICATION_FAILED);
      }
      await this.finishPlayPack(userId, request, recorded);
      const effective = await EntitlementService.getEffectiveEntitlements(userId);
      return {
        success: true,
        status: 'ALREADY_PROCESSED',
        subscription: recorded.subscription ? this.mapSubscription(recorded.subscription) : null,
        entitlements: effective.activeEntitlementsList,
        message: 'Transaction has already been verified and processed.',
      };
    }

    // A coin pack (one-time): coins for gifts and extra messages. The amount comes from the server's catalog.
    if ((verified.rawPayload as { kind?: string }).kind === 'pack') {
      const coins = Number((verified.rawPayload as { coins?: number }).coins) || PLAY_CATALOG.packMessages;
      const transaction = await prisma.purchaseTransaction.create({
        data: {
          userId,
          provider: request.provider.toUpperCase() as any,
          providerTransactionId: verified.providerTransactionId,
          idempotencyKey: request.idempotencyKey,
          productId: verified.productId,
          currency: verified.currency as any,
          amountMinorUnits: verified.amountMinorUnits,
          status: 'SUCCEEDED',
          rawReceiptData: request.receiptData,
          metadata: verified.rawPayload as any,
        },
      });
      await CreditWalletService.grantCredits({
        userId,
        amount: coins,
        type: 'PURCHASE',
        idempotencyKey: `message_pack_${verified.providerTransactionId}`,
        description: `${coins} coins`,
        referenceType: 'PURCHASE',
        referenceId: transaction.id,
      });
      await this.finishPlayPack(userId, request, transaction);
      const effective = await EntitlementService.getEffectiveEntitlements(userId);
      return { success: true, status: 'VERIFIED', subscription: null, entitlements: effective.activeEntitlementsList, creditsGranted: coins };
    }

    // 3. Find matching product / plan
    const targetPlanCode = verified.planCode || request.planCode || 'PRO';
    const plan = await prisma.billingPlan.findUnique({
      where: { code: targetPlanCode },
      include: {
        prices: true,
        entitlements: true,
      },
    });

    if (!plan) {
      throw new NotFoundError(`Billing plan '${targetPlanCode}' not found`);
    }

    const price = plan.prices.find(p => p.active) || null;

    // 4. Transactionally persist purchase, subscription, and ledger entries
    // A trial is saved as TRIALING; a cancelled-but-paid Play subscription stays usable until its end.
    const dbStatus = (verified.subscriptionStatus === 'trialing' ? 'TRIALING' : 'ACTIVE') as 'TRIALING' | 'ACTIVE';
    const result = await prisma.$transaction(async (tx) => {
      // Upsert Subscription
      const currentPeriodStart = verified.currentPeriodStart || new Date();
      const currentPeriodEnd = verified.currentPeriodEnd || new Date(currentPeriodStart.getTime() + 30 * 86400000);

      const subscription = await tx.billingSubscription.upsert({
        where: {
          providerSubscriptionId: verified.providerSubscriptionId || `sub_${verified.providerTransactionId}`,
        },
        create: {
          userId,
          planId: plan.id,
          priceId: price?.id,
          status: dbStatus,
          provider: request.provider.toUpperCase() as any,
          providerSubscriptionId: verified.providerSubscriptionId || `sub_${verified.providerTransactionId}`,
          currentPeriodStart,
          currentPeriodEnd,
          trialStart: verified.trialStart,
          trialEnd: verified.trialEnd,
          cancelAtPeriodEnd: false,
        },
        update: {
          planId: plan.id,
          priceId: price?.id,
          status: dbStatus,
          currentPeriodStart,
          currentPeriodEnd,
          cancelAtPeriodEnd: verified.subscriptionStatus === 'cancelled',
          endedAt: null,
          cancelledAt: null,
        },
        include: { plan: true },
      });

      // Record Purchase Transaction
      const transaction = await tx.purchaseTransaction.create({
        data: {
          userId,
          subscriptionId: subscription.id,
          provider: request.provider.toUpperCase() as any,
          providerTransactionId: verified.providerTransactionId,
          idempotencyKey: request.idempotencyKey,
          productId: verified.productId,
          currency: verified.currency as any,
          amountMinorUnits: verified.amountMinorUnits,
          status: 'SUCCEEDED',
          rawReceiptData: request.receiptData,
          metadata: verified.rawPayload as any,
        },
      });

      // Generate invoice record
      const invoiceNumber = `INV-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
      await tx.billingInvoice.create({
        data: {
          subscriptionId: subscription.id,
          transactionId: transaction.id,
          invoiceNumber,
          currency: verified.currency as any,
          subtotalMinor: verified.amountMinorUnits,
          taxMinor: 0,
          totalMinor: verified.amountMinorUnits,
          status: 'SUCCEEDED',
          periodStart: currentPeriodStart,
          periodEnd: currentPeriodEnd,
        },
      });

      return { subscription, transaction };
    });

    // 5. If product is a credit pack, grant credits
    let creditsGranted = 0;
    if (request.productId.toLowerCase().includes('credit')) {
      creditsGranted = 500; // standard bonus/pack
      await CreditWalletService.grantCredits({
        userId,
        amount: creditsGranted,
        type: 'PURCHASE',
        idempotencyKey: `credit_pack_${verified.providerTransactionId}`,
        description: `Credits from ${request.productId}`,
        referenceType: 'PURCHASE',
        referenceId: result.transaction.id,
      });
    }

    // 6. Invalidate cached entitlements
    await EntitlementService.invalidateUserEntitlementsCache(userId);
    Realtime.admin({ kind: 'payment', text: request.productId, id: userId });
    const effective = await EntitlementService.getEffectiveEntitlements(userId);

    return {
      success: true,
      status: 'VERIFIED',
      subscription: this.mapSubscription(result.subscription),
      entitlements: effective.activeEntitlementsList,
      creditsGranted: creditsGranted > 0 ? creditsGranted : undefined,
    };
  }

  /**
   * A Google Play coin pack, once recorded: make sure its coins are credited (idempotent — covers a crash between
   * recording and crediting), then consume it with Google so it can be bought again. A consume that fails is
   * harmless: the app re-sends unconsumed purchases (Restore / next launch) and lands here again.
   */
  private static async finishPlayPack(
    userId: string,
    request: PurchaseVerificationRequest,
    tx: { id: string; userId: string; status: string; providerTransactionId: string | null; metadata: unknown },
  ) {
    const meta = (tx.metadata ?? {}) as { kind?: string; coins?: number };
    if (request.provider !== 'google' || meta.kind !== 'pack' || tx.status !== 'SUCCEEDED' || tx.userId !== userId) return;
    const coins = Number(meta.coins) || 0;
    if (coins > 0 && tx.providerTransactionId) {
      await CreditWalletService.grantCredits({
        userId,
        amount: coins,
        type: 'PURCHASE',
        idempotencyKey: `message_pack_${tx.providerTransactionId}`,
        description: `${coins} coins`,
        referenceType: 'PURCHASE',
        referenceId: tx.id,
      });
    }
    await consumeProduct(request.productId, request.receiptData).catch((err) =>
      logger.warn(`[Billing] Consuming Play pack ${tx.id} failed (will retry on restore): ${err instanceof Error ? err.message : 'Unknown'}`),
    );
  }

  /**
   * Restore previous purchases for user without duplicating records.
   */
  public static async restorePurchases(
    userId: string,
    providerType: BillingProviderType,
    receiptData?: string
  ): Promise<RestorePurchasesResponse> {
    const provider = BillingProviderFactory.getProvider(providerType);
    const restoredItems = await provider.restorePurchases({ receiptData });

    let restoredCount = 0;
    let activeSub: BillingSubscription | null = null;

    for (const item of restoredItems) {
      if (item.status === 'active' && item.currentPeriodEnd > new Date()) {
        const plan = await prisma.billingPlan.findFirst({
          where: { isActive: true, code: { not: 'FREE' } },
        });

        if (plan) {
          const subscription = await prisma.billingSubscription.upsert({
            where: {
              providerSubscriptionId: item.subscriptionId || `sub_${item.transactionId}`,
            },
            create: {
              userId,
              planId: plan.id,
              status: 'ACTIVE',
              provider: providerType.toUpperCase() as any,
              providerSubscriptionId: item.subscriptionId || `sub_${item.transactionId}`,
              currentPeriodStart: new Date(),
              currentPeriodEnd: item.currentPeriodEnd,
            },
            update: {
              userId, // re-link to current authenticated user
              status: 'ACTIVE',
              currentPeriodEnd: item.currentPeriodEnd,
            },
            include: { plan: true },
          });

          restoredCount++;
          activeSub = this.mapSubscription(subscription);
        }
      }
    }

    await EntitlementService.invalidateUserEntitlementsCache(userId);
    const effective = await EntitlementService.getEffectiveEntitlements(userId);

    return {
      success: true,
      restoredCount,
      activeSubscription: activeSub,
      entitlements: effective.activeEntitlementsList,
      syncedAt: new Date().toISOString(),
    };
  }

  private static mapSubscription(sub: any): BillingSubscription {
    return {
      id: sub.id,
      userId: sub.userId,
      planId: sub.planId,
      planCode: sub.plan?.code || 'PRO',
      planName: sub.plan?.name || 'Pro Plan',
      status: sub.status.toLowerCase(),
      provider: sub.provider.toLowerCase(),
      providerSubscriptionId: sub.providerSubscriptionId,
      currentPeriodStart: sub.currentPeriodStart.toISOString(),
      currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
      trialStart: sub.trialStart ? sub.trialStart.toISOString() : null,
      trialEnd: sub.trialEnd ? sub.trialEnd.toISOString() : null,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      cancelledAt: sub.cancelledAt ? sub.cancelledAt.toISOString() : null,
      endedAt: sub.endedAt ? sub.endedAt.toISOString() : null,
      gracePeriodEnd: sub.gracePeriodEnd ? sub.gracePeriodEnd.toISOString() : null,
      priceAmountMinorUnits: 999,
      currency: 'USD',
      billingInterval: 'month',
      createdAt: sub.createdAt.toISOString(),
      updatedAt: sub.updatedAt.toISOString(),
    };
  }
}
