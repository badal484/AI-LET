import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from '../common/BottomSheet.js';
import { ToastService } from '../common/Toast.js';
import { StoreBilling, type CoinPack } from '../../services/storeBilling.js';
import { useBillingStore } from '../../stores/billingStore.js';
import { tapFeedback } from '../../utils/motion.js';
import { Skeleton } from '../common/Skeleton.js';
import { Button } from '../common/Button.js';
import { loadUpiConfig, payWithRazorpay, rupees } from '../../services/razorpayCheckout.js';

import { darkThemeColors } from '../../theme/index.js';
import { indiaPrice } from '../../utils/region.js';
/**
 * "Get coins": the three Google Play coin packs. Coins pay for gifts and for messages beyond the daily
 * allowance. Prices are Play's own (localized); how many coins each pack gives is our server's.
 */
const BADGE: Record<string, string> = {
  coins_100: 'Starter',
  coins_330: '+10% bonus',
  coins_1000: '+25% bonus',
};

const FALLBACK_PRICES: Record<string, string> = {
  coins_100: '₹49',
  coins_330: '₹149',
  coins_1000: '₹399',
};

export const CoinStoreSheet: React.FC<{ visible: boolean; onClose: () => void; reason?: string }> = ({ visible, onClose, reason }) => {
  const [packs, setPacks] = useState<CoinPack[] | null>(null);
  /** Google Play's packs when Play can sell them; otherwise the same packs paid with UPI (Razorpay). */
  const [viaUpi, setViaUpi] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Bumped by "Try again" to load the packs once more.
  const [attempt, setAttempt] = useState(0);
  const balance = useBillingStore((s) => s.creditWallet?.availableBalance ?? 0);
  const reload = useBillingStore((s) => s.loadBillingState);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setPacks(null);
    void reload().catch(() => undefined); // their current balance
    (async () => {
      const play = await StoreBilling.loadCoinPacks().catch(() => [] as CoinPack[]);
      const cfg = await loadUpiConfig();
      // If Google Play has active products returned by Play Store, sell via Google Play
      if (play.length > 0) {
        if (alive) {
          setViaUpi(false);
          setPacks(play);
        }
        return;
      }
      // If Play is not ready or has no coin products, sell directly via Razorpay (UPI, GPay, PhonePe, Paytm, Cards)
      if (cfg?.enabled && (cfg.coinPacks?.length ?? 0) > 0) {
        if (!alive) return;
        setViaUpi(true);
        setPacks(
          cfg.coinPacks.map((p) => ({
            id: p.id,
            coins: p.coins,
            price: rupees(p.amountMinorUnits) || FALLBACK_PRICES[p.id] || 'Buy',
          }))
        );
        return;
      }
      // Fallback if offline or unconfigured
      if (alive) {
        setViaUpi(false);
        setPacks([
          { id: 'coins_100', coins: 100, price: indiaPrice('₹49') || 'Buy' },
          { id: 'coins_330', coins: 330, price: indiaPrice('₹149') || 'Buy' },
          { id: 'coins_1000', coins: 1000, price: indiaPrice('₹399') || 'Buy' },
        ]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [visible, reload, attempt]);

  const buy = async (pack: CoinPack) => {
    tapFeedback();
    setBusy(pack.id);
    try {
      const r = viaUpi ? await payWithRazorpay({ kind: 'coins', packId: pack.id }) : await StoreBilling.buyCoins(pack.id);
      if (r.ok) {
        await reload().catch(() => undefined);
        ToastService.show({ message: `🪙 ${pack.coins} coins added`, type: 'success', duration: 2500 });
        onClose();
      } else if (r.message) {
        ToastService.show({ message: r.message, type: 'error', duration: 3500 });
      }
    } catch (err: any) {
      ToastService.show({ message: err?.message || 'Payment could not be completed.', type: 'error', duration: 3500 });
    } finally {
      setBusy(null);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View style={styles.body}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Get coins</Text>
            <Text style={styles.sub}>For gifts, and messages after your daily limit</Text>
          </View>
          <View style={styles.balance} accessibilityLabel={`You have ${balance} coins`}>
            <View style={styles.coinDot} />
            <Text style={styles.balanceText}>{balance.toLocaleString('en-IN')}</Text>
          </View>
        </View>

        {reason ? <Text style={styles.reason}>{reason}</Text> : null}

        {packs === null ? (
          <View style={styles.list}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={68} borderRadius={18} />
            ))}
          </View>
        ) : packs.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.empty}>Coin packs didn't load. Check your connection.</Text>
            <Button label="Try again" variant="secondary" size="sm" onPress={() => setAttempt((n) => n + 1)} />
          </View>
        ) : (
          <View style={styles.list}>
            {packs.map((pack) => {
              const best = pack.id === 'coins_1000';
              const displayPrice = pack.price || FALLBACK_PRICES[pack.id] || 'Buy';
              return (
                <Pressable
                  key={pack.id}
                  onPress={() => buy(pack)}
                  disabled={busy !== null}
                  style={({ pressed }) => [styles.row, best && styles.rowBest, pressed && styles.pressed, busy !== null && busy !== pack.id && styles.dim]}
                  accessibilityRole="button"
                  accessibilityLabel={`${pack.coins} coins for ${displayPrice}${best ? ', best value' : ''}`}
                >
                  <View style={styles.coinStack}>
                    <View style={[styles.coin, styles.coinBack]} />
                    <View style={styles.coin} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.countRow}>
                      <Text style={styles.count}>{pack.coins.toLocaleString('en-IN')}</Text>
                      <Text style={styles.unit}>coins</Text>
                      {best ? (
                        <View style={styles.bestTag}>
                          <Text style={styles.bestTagText}>BEST VALUE</Text>
                        </View>
                      ) : null}
                    </View>
                    {BADGE[pack.id] ? <Text style={styles.badge}>{BADGE[pack.id]}</Text> : null}
                  </View>
                  <View style={[styles.price, best && styles.priceBest]}>
                    {busy === pack.id ? (
                      <ActivityIndicator color={best ? darkThemeColors.accentText : darkThemeColors.textPrimary} size="small" />
                    ) : (
                      <Text style={[styles.priceText, best && styles.priceTextBest]}>{displayPrice}</Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
        <Text style={styles.foot}>{viaUpi ? 'Pay with UPI, cards or wallets' : 'Paid securely through Google Play'} · one-time, no subscription</Text>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  body: { gap: 14, paddingBottom: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { color: darkThemeColors.textPrimary, fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  sub: { color: darkThemeColors.textSecondary, fontSize: 13, marginTop: 2 },
  balance: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 999, backgroundColor: darkThemeColors.surfaceHover },
  coinDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: darkThemeColors.gold },
  balanceText: { color: darkThemeColors.textPrimary, fontSize: 14, fontWeight: '800' },
  reason: { color: darkThemeColors.textPrimary, fontSize: 14, lineHeight: 20, backgroundColor: darkThemeColors.surfaceHover, borderRadius: 14, padding: 12 },
  list: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingHorizontal: 14, borderRadius: 18, backgroundColor: darkThemeColors.surfaceElevated, borderWidth: 1, borderColor: 'transparent' },
  rowBest: { borderColor: darkThemeColors.textPrimary },
  pressed: { opacity: 0.88, transform: [{ scale: 0.985 }] },
  dim: { opacity: 0.5 },
  coinStack: { width: 34, height: 30 },
  coin: { position: 'absolute', left: 0, bottom: 0, width: 26, height: 26, borderRadius: 13, backgroundColor: darkThemeColors.gold, borderWidth: 2, borderColor: darkThemeColors.surfaceElevated },
  coinBack: { left: 8, bottom: 4, opacity: 0.55 },
  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  count: { color: darkThemeColors.textPrimary, fontSize: 20, fontWeight: '800' },
  unit: { color: darkThemeColors.textSecondary, fontSize: 13, fontWeight: '600' },
  bestTag: { marginLeft: 6, alignSelf: 'center', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: darkThemeColors.accent },
  bestTagText: { color: darkThemeColors.accentText, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6 },
  badge: { color: darkThemeColors.textMuted, fontSize: 12.5, marginTop: 1 },
  price: { minWidth: 76, height: 38, paddingHorizontal: 14, borderRadius: 999, backgroundColor: darkThemeColors.surfaceHover, alignItems: 'center', justifyContent: 'center' },
  priceBest: { backgroundColor: darkThemeColors.accent },
  priceText: { color: darkThemeColors.textPrimary, fontSize: 15, fontWeight: '800' },
  priceTextBest: { color: darkThemeColors.accentText },
  emptyBox: { alignItems: 'center', gap: 12, paddingVertical: 18 },
  empty: { color: darkThemeColors.textSecondary, fontSize: 14, textAlign: 'center' },
  foot: { color: darkThemeColors.textMuted, fontSize: 12, textAlign: 'center' },
});
