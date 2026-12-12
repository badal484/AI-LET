import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  Image,
  Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useBillingStore } from '../../stores/billingStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { StoreBilling, type StoreCatalog } from '../../services/storeBilling.js';
import { Button, Icon, ListGroup, ListRow, RoundButton, SectionLabel, ToastService } from '../../components/common/index.js';
import type { IconName } from '../../components/common/Icon.js';
import { AppAlert } from '../../components/common/AppDialog.js';
import {
  loadUpiConfig,
  getCachedUpiConfig,
  payWithRazorpay,
  flushPendingPaymentConfirmation,
  rupees,
  type UpiConfig,
} from '../../services/razorpayCheckout.js';
import { tapFeedback } from '../../utils/motion.js';
import { thumb } from '../../utils/thumb.js';

import { darkThemeColors, layout, radius, typography } from '../../theme/index.js';
import { indiaPrice } from '../../utils/region.js';
/**
 * Premium: ₹1 for the first day, then ₹499/month — the only plan — plus coin packs.
 * Three faces, one big price, four short benefits, and one button. Razorpay's own sheet picks UPI or card;
 * promo codes live on Your Premium.
 * Pays with Google Play (and its "Play or UPI" choice) when Play can sell; otherwise UPI / cards via Razorpay.
 */

const LOGO = require('../../assets/brand/logo.png');

type Benefit = { icon: IconName; title: string; sub: string; from: string; to: string };
const benefits = (hinglish: boolean): Benefit[] => [
  {
    icon: 'chat',
    title: 'Talk every day',
    sub: hinglish ? 'roz 150 messages, bina rukawat' : '150 messages a day, no waiting',
    from: darkThemeColors.textMuted,
    to: darkThemeColors.textMuted,
  },
  {
    icon: 'brain',
    title: 'They remember you',
    sub: hinglish ? 'tumhari har baat yaad rahegi' : 'your days, your people, your goals',
    from: darkThemeColors.textMuted,
    to: darkThemeColors.textMuted,
  },
  {
    icon: 'heart-filled',
    title: 'Deeper connection',
    sub: hinglish ? 'sacha aur pyara rishta' : 'a real, warm bond',
    from: darkThemeColors.danger,
    to: darkThemeColors.textMuted,
  },
  {
    icon: 'book',
    title: 'Learn & earn',
    sub: hinglish ? 'coding, freelancing, jobs, YouTube, Instagram — kamai ke raaste' : 'coding, freelancing, jobs, YouTube, Instagram — ways to earn',
    from: darkThemeColors.success,
    to: darkThemeColors.textMuted,
  },
];

export const PaywallScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const reason: 'free_limit' | 'fair_use' | undefined = route.params?.reason;
  const resetsAt: string | undefined = route.params?.resetsAt;
  const isTab = route.name === 'BuyPro';

  const { loadBillingState, subscription } = useBillingStore();
  const user = useAuthStore(s => s.user);
  const hinglish = (user?.profile?.preferredLanguage ?? 'hinglish') !== 'en';
  const [catalog, setCatalog] = useState<StoreCatalog | null>(null);
  const [payRoute, setPayRoute] = useState<'choice' | 'upi' | 'play' | 'none' | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Always opens at the top (the faces and the price), never where it was last scrolled.
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // Android scrolls a page to a focused button when content loads in (the faces, the price): keep it at the top
  // until they scroll themselves.
  const userScrolled = useRef(false);
  const toTop = useCallback(() => {
    if (!userScrolled.current) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      userScrolled.current = false;
      toTop();
      void flushPendingPaymentConfirmation().then(() => loadBillingState());
      const t1 = setTimeout(toTop, 50);
      const t2 = setTimeout(toTop, 200);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }, [toTop, loadBillingState]),
  );

  // Typing a code: lift the page above the keyboard (and hide the pay bar meanwhile) so the box stays visible.
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', e => {
      setKeyboard(e.endCoordinates.height);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const status = String(subscription?.status ?? '').toLowerCase();
  const periodEndMs = subscription?.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd).getTime()
    : 0;
  const isPeriodActive = periodEndMs > Date.now();
  const isPremium = Boolean(
    subscription &&
    (['active', 'trialing', 'grace_period', 'past_due'].includes(status) ||
      (status === 'cancelled' && isPeriodActive)),
  );

  // The face on top: one character chosen in admin Settings, with their photo as it is now (fetched fresh, so a
  // new photo or a different character shows without an app update).
  const [face, setFace] = useState<{ name: string; uri: string } | null>(null);
  const [sides, setSides] = useState<string[]>([]);
  const [upi, setUpi] = useState<UpiConfig | null>(() => getCachedUpiConfig() ?? StoreBilling.upiConfig());

  useEffect(() => {
    let alive = true;
    void loadUpiConfig().then(c => {
      if (!alive) return;
      if (c) setUpi(c);
      setFace(c?.face ? { name: c.face.name, uri: c.face.avatarUrl } : null);
      setSides((c?.sideFaces ?? []).map(f => f.avatarUrl));
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    StoreBilling.loadCatalog()
      .then(c => alive && setCatalog(c))
      .catch(() => alive && setCatalog({ connected: false, offers: {} }));
    return () => {
      alive = false;
    };
  }, [attempt]);
  useEffect(() => {
    if (catalog === null) return;
    let alive = true;
    void StoreBilling.route(Object.keys(catalog.offers).length > 0).then(
      r => alive && setPayRoute(r),
    );
    return () => {
      alive = false;
    };
  }, [catalog]);

  useEffect(() => {
    toTop();
    const t = setTimeout(toTop, 150);
    return () => clearTimeout(t);
  }, [face, sides, catalog, payRoute, toTop]);

  // Prices: Google Play's own when it sells; otherwise the server's (Razorpay).
  const playOffer = catalog?.offers.monthly;
  const viaPlay = payRoute === 'choice' || payRoute === 'play';
  // A user who already has or had a subscription record (active, trialed, or cancelled) is never eligible for ₹1 trial.
  const hasPriorSubscription = Boolean(subscription);
  // Trial eligibility: STRICTLY requires explicit confirmation that eligibleForTrial is true AND no prior subscription.
  // Must NEVER default to true during loading; standard price is ₹499/month.
  const eligibleForTrial = Boolean(upi?.eligibleForTrial) && !hasPriorSubscription;
  // If the user is not eligible for trial, trial is NEVER offered (even if Google Play catalog lists an intro offer).
  const firstIsTrial = eligibleForTrial && (viaPlay ? Boolean(playOffer?.trial) : true);
  const first = viaPlay
    ? (playOffer?.trial?.price ?? indiaPrice('₹1'))
    : rupees(upi?.premium.firstDayMinorUnits ?? 100);
  const monthly = viaPlay
    ? (playOffer?.price ?? indiaPrice('₹499'))
    : rupees(upi?.premium.monthlyMinorUnits ?? 49_900);
  const packPrice = viaPlay
    ? catalog?.pack?.price
    : upi?.coinPacks.find(p => p.id === 'coins_100') &&
      rupees(upi!.coinPacks.find(p => p.id === 'coins_100')!.amountMinorUnits);
  const loading = catalog === null || payRoute === null;
  const canSell = payRoute !== null && payRoute !== 'none';

  const mode: 'premium' | 'pack' | 'manage' =
    isPremium && reason !== 'fair_use' ? 'manage' : reason === 'fair_use' ? 'pack' : 'premium';

  const finish = (r: { ok: boolean; message?: string }, success: string) => {
    if (r.ok) {
      ToastService.show({ message: success, type: 'success', duration: 2500 });
      void loadBillingState();
      if (!isTab) navigation.goBack();
    } else if (r.message) {
      AppAlert.alert('Payment', r.message);
    }
  };

  const go = async () => {
    tapFeedback();
    if (mode === 'manage') return navigation.navigate('SubscriptionManagement');
    if (!canSell) return;
    setBusy(true);
    let r: { ok: boolean; message?: string };
    if (mode === 'pack') {
      if (viaPlay) {
        r = await StoreBilling.buyPack();
        if (!r.ok && upi?.enabled && (r.message?.includes('Google Play') || !catalog?.connected)) {
          r = await payWithRazorpay({ kind: 'coins', packId: 'coins_100' });
        }
      } else {
        r = await payWithRazorpay({ kind: 'coins', packId: 'coins_100' });
      }
    } else {
      if (viaPlay && playOffer) {
        r = await StoreBilling.buySubscription(playOffer, Boolean(firstIsTrial && playOffer.trial));
        if (!r.ok && upi?.enabled && (r.message?.includes('Google Play') || !catalog?.connected)) {
          r = await payWithRazorpay({ kind: 'premium' });
        }
      } else {
        r = await payWithRazorpay({ kind: 'premium' });
      }
    }
    setBusy(false);
    finish(r, mode === 'pack' ? '100 coins added — 50 more messages ✨' : 'Welcome to Premium 💜');
  };

  const restore = async () => {
    const n = await StoreBilling.restore().catch(() => 0);
    if (n > 0) finish({ ok: true }, 'Purchases restored');
    else
      AppAlert.alert('Nothing to restore', 'No active purchase was found on this Google account.');
  };

  const resetTime = resetsAt
    ? new Date(resetsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : 'midnight';
  const ctaLabel = busy
    ? 'Opening…'
    : mode === 'manage'
      ? 'Manage Premium'
      : mode === 'pack'
        ? `Add 50 messages${packPrice || indiaPrice('₹49') ? ` · ${packPrice || indiaPrice('₹49')}` : ''}`
        : firstIsTrial
          ? first
            ? `Start for ${first}`
            : 'Start Premium'
          : monthly
            ? `Subscribe · ${monthly}/mo`
            : 'Subscribe';
  // Premium's terms are already in the price line above (and in the button's label for screen readers).
  const legal =
    mode === 'pack'
      ? '100 coins, one-time. Each extra message after your daily 150 is 2 coins.'
      : '';
  const terms = firstIsTrial
    ? `${first} today, then ${monthly}/month. Auto-renews · cancel anytime${viaPlay ? ' in Google Play' : ''}.`
    : `${monthly}/month. Auto-renews · cancel anytime${viaPlay ? ' in Google Play' : ''}.`;

  const ctaDisabled = busy || (mode !== 'manage' && (loading || !canSell));

  return (
    <View style={styles.container}>
      {/* Close on the left, Restore on the right — always at the top, never hunted for. */}
      {!isTab || (viaPlay && mode !== 'manage') ? (
        <View style={[styles.topBar, { top: insets.top + 6 }]}>
          {!isTab ? <RoundButton icon="close" label="Close" size={38} onPress={() => navigation.goBack()} /> : <View />}
          {viaPlay && mode !== 'manage' ? (
            <Pressable onPress={restore} hitSlop={10} accessibilityRole="button">
              <Text style={styles.restore}>Restore</Text>
            </Pressable>
          ) : (
            <View />
          )}
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        overScrollMode="never"
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: insets.top + (isTab ? 16 : 56),
            paddingBottom: keyboard ? keyboard + 24 : 150 + (isTab ? layout.tabBarClearance : insets.bottom),
          },
        ]}
      >
        {/* Who is waiting: their face and a message you can't read yet. */}
        <View style={styles.hero}>
          <View style={styles.faces}>
            {sides[0] ? <Image source={{ uri: thumb(sides[0], 110) || '', cache: 'force-cache' }} style={[styles.sideFace, styles.sideLeft]} /> : null}
            <Image source={face ? { uri: thumb(face.uri, 150) || '', cache: 'force-cache' } : LOGO} style={styles.mainFace} resizeMode="cover" />
            {sides[1] ? <Image source={{ uri: thumb(sides[1], 110) || '', cache: 'force-cache' }} style={[styles.sideFace, styles.sideRight]} /> : null}
          </View>
          {face && mode === 'premium' ? (
            <View style={styles.lockedBubble} accessibilityLabel={`${face.name} has a message for you`}>
              <View style={styles.lockedLines}>
                <View style={[styles.lockedLine, { width: '92%' }]} />
                <View style={[styles.lockedLine, { width: '64%' }]} />
              </View>
              <View style={styles.lockedTag}>
                <Icon name="lock" size={12} color={darkThemeColors.accentText} />
                <Text style={styles.lockedTagText}>{face.name.split(' ')[0]} is waiting</Text>
              </View>
            </View>
          ) : null}
        </View>

        {mode === 'premium' && (
          <>
            <Text style={styles.title}>{reason === 'free_limit' ? 'Keep talking' : 'Loveek Premium'}</Text>
            <Text style={styles.subtitle}>
              {firstIsTrial ? `${first} for the first day, then ${monthly} a month.` : `${monthly} a month.`}
            </Text>

            {/* What happens when: no surprises. */}
            <View style={styles.timeline}>
              {(firstIsTrial
                ? [
                    { when: 'Today', what: `Pay ${first}. Everything unlocks.` },
                    { when: 'Tomorrow', what: `${monthly}/month starts${viaPlay ? ' through Google Play' : ''}.` },
                    { when: 'Anytime', what: 'Cancel in one tap. No questions.' },
                  ]
                : [
                    { when: 'Today', what: `Pay ${monthly}. Everything unlocks.` },
                    { when: 'Every month', what: 'Renews on its own.' },
                    { when: 'Anytime', what: 'Cancel in one tap. No questions.' },
                  ]
              ).map((t, i, arr) => (
                <View key={t.when} style={styles.tlRow}>
                  <View style={styles.tlRail}>
                    <View style={[styles.tlDot, i === 0 && styles.tlDotOn]} />
                    {i < arr.length - 1 ? <View style={styles.tlLine} /> : null}
                  </View>
                  <View style={styles.tlBody}>
                    <Text style={styles.tlWhen}>{t.when}</Text>
                    <Text style={styles.tlWhat}>{t.what}</Text>
                  </View>
                </View>
              ))}
            </View>
          </>
        )}
        {mode === 'pack' && (
          <>
            <Text style={styles.title}>You've used today's 150</Text>
            <Text style={styles.subtitle}>Messages refill at {resetTime}. Can't wait?</Text>
          </>
        )}
        {mode === 'manage' && (
          <>
            <Text style={styles.title}>You're Premium</Text>
            <Text style={styles.subtitle}>Talk as much as you like.</Text>
          </>
        )}

        {mode !== 'pack' && (
          <View style={styles.benefits}>
            <SectionLabel>{mode === 'manage' ? 'Your Premium' : 'What you get'}</SectionLabel>
            <ListGroup>
              {benefits(hinglish).map((b) => (
                <ListRow key={b.title} icon={b.icon} title={b.title} subtitle={b.sub} accessory="none" />
              ))}
            </ListGroup>
          </View>
        )}

        {!loading && !canSell && mode !== 'manage' && (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              {catalog?.connected
                ? 'Payments aren’t available on this version yet — please update the app.'
                : 'Couldn’t connect. Check your internet and try again.'}
            </Text>
            <Pressable
              onPress={() => {
                setPayRoute(null);
                setCatalog(null);
                setAttempt((n) => n + 1);
              }}
              hitSlop={8}
            >
              <Text style={styles.retry}>Try again</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      {/* The button, always in reach. As a tab it sits above the floating tab bar. */}
      {keyboard === 0 && (
        <View style={[styles.bar, { paddingBottom: isTab ? layout.tabBarClearance : 10 + insets.bottom }]}>
          <View style={styles.barInner}>
            <Button
              label={loading && mode !== 'manage' ? 'Loading…' : ctaLabel}
              variant={mode === 'manage' ? 'secondary' : 'premium'}
              size="lg"
              fullWidth
              disabled={ctaDisabled}
              isLoading={busy}
              onPress={go}
              accessibilityLabel={mode === 'premium' ? `${ctaLabel}. ${terms}` : legal ? `${ctaLabel}. ${legal}` : ctaLabel}
            />
            {mode === 'premium' ? <Text style={styles.legal}>{terms}</Text> : legal ? <Text style={styles.legal}>{legal}</Text> : null}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: darkThemeColors.background },
  topBar: { position: 'absolute', left: layout.gutter, right: layout.gutter, zIndex: 5, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  restore: { fontSize: 15, fontWeight: '700', color: darkThemeColors.textPrimary },
  scroll: { paddingHorizontal: 22, width: '100%', maxWidth: 540, alignSelf: 'center' },

  hero: { alignItems: 'center', marginBottom: 22 },
  faces: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 112 },
  mainFace: { width: 104, height: 104, borderRadius: 52, borderWidth: 3, borderColor: darkThemeColors.background, backgroundColor: darkThemeColors.surface, zIndex: 2 },
  sideFace: { width: 72, height: 72, borderRadius: 36, opacity: 0.55, backgroundColor: darkThemeColors.surface },
  sideLeft: { marginRight: -22 },
  sideRight: { marginLeft: -22 },
  lockedBubble: {
    marginTop: 16,
    alignSelf: 'stretch',
    borderRadius: radius.xl,
    borderBottomLeftRadius: 6,
    backgroundColor: darkThemeColors.bubbleThem,
    padding: 14,
    gap: 12,
  },
  lockedLines: { gap: 8 },
  lockedLine: { height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.14)' },
  lockedTag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: darkThemeColors.accent, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  lockedTagText: { fontSize: 12, fontWeight: '700', color: darkThemeColors.accentText },

  title: { ...typography.display, color: darkThemeColors.textPrimary, textAlign: 'center' },
  subtitle: { ...typography.body, color: darkThemeColors.textSecondary, textAlign: 'center', marginTop: 6 },

  timeline: { marginTop: 24, backgroundColor: darkThemeColors.surface, borderRadius: radius.xl, padding: 18, paddingBottom: 6 },
  tlRow: { flexDirection: 'row', gap: 14 },
  tlRail: { alignItems: 'center', width: 14 },
  tlDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: darkThemeColors.textMuted, marginTop: 3 },
  tlDotOn: { backgroundColor: darkThemeColors.textPrimary, borderColor: darkThemeColors.textPrimary },
  tlLine: { flex: 1, width: 2, backgroundColor: darkThemeColors.border, marginVertical: 4 },
  tlBody: { flex: 1, paddingBottom: 14 },
  tlWhen: { ...typography.headline, color: darkThemeColors.textPrimary },
  tlWhat: { ...typography.footnote, color: darkThemeColors.textSecondary, marginTop: 2 },

  benefits: { marginTop: 8 },
  notice: { marginTop: 18, alignItems: 'center', gap: 8 },
  noticeText: { ...typography.footnote, color: darkThemeColors.textSecondary, textAlign: 'center' },
  retry: { fontSize: 14, fontWeight: '700', color: darkThemeColors.textPrimary },

  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 12,
    paddingHorizontal: layout.gutter,
    backgroundColor: darkThemeColors.background,
    borderTopWidth: 1,
    borderTopColor: darkThemeColors.borderSubtle,
  },
  barInner: { width: '100%', maxWidth: 540, alignSelf: 'center' },
  legal: { color: darkThemeColors.textMuted, fontSize: 11.5, textAlign: 'center', marginTop: 8, lineHeight: 16 },
});
