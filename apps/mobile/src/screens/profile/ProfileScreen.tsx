import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore.js';
import { useBillingStore } from '../../stores/billingStore.js';
import { Avatar, Button, Icon, ListGroup, ListRow, SectionLabel, StatTile, ToastService, type IconName } from '../../components/common/index.js';
import { NotificationApi } from '../../services/api/notificationApi.js';
import { api } from '../../services/api/client.js';
import { ConversationApi } from '../../services/api/conversationApi.js';
import { APP_VERSION } from '../../config/appInfo.js';
import { darkThemeColors, layout, radius, typography } from '../../theme/index.js';
import type { RootStackParamList } from '../../navigation/types.js';
import { AppAlert } from '../../components/common/AppDialog.js';
import { CoinStoreSheet } from '../../components/billing/CoinStoreSheet.js';
import { StoreBilling } from '../../services/storeBilling.js';
import { getCachedUpiConfig, rupees } from '../../services/razorpayCheckout.js';
import { inIndia } from '../../utils/region.js';

/**
 * Profile: who you are, your plan, and four settings — nothing else.
 * (Older screens — credits wallet, documents, personalization — are no longer linked here.)
 */

interface Row {
  icon: IconName;
  title: string;
  subtitle: string;
  route: keyof RootStackParamList;
}
const ROWS: Row[] = [
  { icon: 'palette', title: 'Chat preferences', subtitle: 'Language, how they address you', route: 'PreferencesSettings' },
  { icon: 'bell', title: 'More notification settings', subtitle: 'Previews, reminders, quiet hours times', route: 'NotificationSettings' },
  { icon: 'shield', title: 'Privacy & account', subtitle: 'Your data, delete account', route: 'SafetyPrivacySettings' },
  { icon: 'chat', title: 'Help & contact us', subtitle: 'Quick answers, write to us', route: 'Help' },
];

interface Allowance {
  premium: boolean;
  used: number;
  limit: number;
  credits?: number;
  resetsAt: string;
  enforced: boolean;
}

const date = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export const ProfileScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const { user, logout } = useAuthStore();
  const { subscription, loadBillingState } = useBillingStore();
  const coins = useBillingStore((st) => st.creditWallet?.availableBalance ?? 0);
  const [coinStoreOpen, setCoinStoreOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  const displayName = user?.profile?.displayName || user?.email?.split('@')[0] || 'You';

  useEffect(() => {
    void loadBillingState();
  }, [loadBillingState]);

  const { data: allowance } = useQuery({
    queryKey: ['billing', 'allowance'],
    queryFn: async () => (await api.get('/billing/allowance')).data.data as Allowance,
    staleTime: 30_000,
  });
  // Shares the Chats list's cache: no extra request when Chats was opened.
  const { data: chats } = useQuery({
    queryKey: ['conversations', 'list'],
    queryFn: () => ConversationApi.listConversations({ limit: 50 }),
    staleTime: 60_000,
  });
  const characters = chats?.items?.length ?? 0;

  // The two notification switches people change most, right here (the rest stay in Notifications).
  const queryClient = useQueryClient();
  const { data: notifPrefs } = useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: () => NotificationApi.getPreferences(),
    staleTime: 60_000,
  });
  const setNotif = async (patch: { proactivityEnabled?: boolean; quietHoursEnabled?: boolean }) => {
    const before = notifPrefs;
    queryClient.setQueryData(['notifications', 'preferences'], (old: typeof notifPrefs) => (old ? { ...old, ...patch } : old));
    try {
      const saved = await NotificationApi.updatePreferences(patch);
      queryClient.setQueryData(['notifications', 'preferences'], saved);
    } catch {
      queryClient.setQueryData(['notifications', 'preferences'], before);
      ToastService.show({ message: 'Could not save. Please try again.', type: 'error', duration: 3000 });
    }
  };

  const status = String(subscription?.status ?? '').toLowerCase();
  const periodEndMs = subscription?.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd).getTime()
    : 0;
  const isPeriodActive = periodEndMs > Date.now();
  const premium = Boolean(
    subscription &&
    (['active', 'trialing', 'grace_period', 'past_due'].includes(status) ||
      (status === 'cancelled' && isPeriodActive)),
  ) || Boolean(allowance?.premium);
  const upi = StoreBilling.upiConfig() ?? getCachedUpiConfig();
  const hasPriorSubscription = Boolean(subscription);
  const eligibleForTrial = Boolean(upi?.eligibleForTrial) && !hasPriorSubscription;
  const monthlyPrice = rupees(upi?.premium?.monthlyMinorUnits ?? 49_900);
  const planCtaText = !inIndia() ? 'Go Premium' : eligibleForTrial ? 'Start ₹1' : `${monthlyPrice}/mo`;
  const trial = status === 'trialing';
  const cancelling = Boolean(subscription?.cancelAtPeriodEnd) || status === 'cancelled';
  const left = allowance ? Math.max(0, allowance.limit - allowance.used) : null;

  const saveName = async () => {
    const next = name.trim();
    if (!next || next === displayName) return setEditing(false);
    setSaving(true);
    try {
      await api.patch('/users/profile', { displayName: next.slice(0, 50) });
      useAuthStore.setState((s) => (s.user ? { user: { ...s.user, profile: { ...(s.user.profile ?? {}), displayName: next } as never } } : s));
      ToastService.show({ message: 'Name updated', type: 'success', duration: 2000 });
      setEditing(false);
    } catch {
      ToastService.show({ message: 'Could not save. Please try again.', type: 'error', duration: 3000 });
    } finally {
      setSaving(false);
    }
  };

  const signOut = () =>
    AppAlert.alert('Sign out?', 'Your chats and memories stay safe — sign in again any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void logout() },
    ]);

  const planLine = premium
    ? subscription?.currentPeriodEnd
      ? cancelling
        ? `Ends on ${date(subscription.currentPeriodEnd)}`
        : trial
          ? `${inIndia() ? '₹499/month' : 'Monthly plan'} from ${date(subscription.currentPeriodEnd)}`
          : `Renews on ${date(subscription.currentPeriodEnd)}`
      : '150 messages a day'
    : '150 messages a day, and they remember you';

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + layout.tabBarClearance }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.screenTitle}>Profile</Text>

        {/* One card: you, your numbers, your plan. */}
        <View style={styles.card}>
          <View style={styles.me}>
            <Avatar name={displayName} size="lg" />
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {displayName}
              </Text>
              <Text style={styles.email} numberOfLines={1}>
                {user?.email}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setName(displayName);
                setEditing(true);
              }}
              style={styles.editBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Edit your name"
            >
              <Text style={styles.editText}>Edit</Text>
            </Pressable>
          </View>

          <View style={styles.stats}>
            <StatTile value={String(characters)} label={characters === 1 ? 'chat' : 'chats'} onPress={() => navigation.navigate('Conversations' as never)} />
            <StatTile value={coins.toLocaleString('en-IN')} label="coins" gold onPress={() => setCoinStoreOpen(true)} />
            <StatTile value={allowance?.enforced && left !== null ? String(left) : premium ? '150' : '—'} label="left today" />
          </View>

          <Pressable
            style={({ pressed }) => [styles.plan, premium && styles.planOn, pressed && styles.pressed]}
            onPress={() => navigation.navigate(premium ? 'SubscriptionManagement' : ('Paywall' as never), {} as never)}
            accessibilityRole="button"
            accessibilityLabel={premium ? `Premium. ${planLine}` : `Get Premium. ${planLine}`}
          >
            <Icon name="crown" size={20} color={premium ? darkThemeColors.textPrimary : darkThemeColors.accentText} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.planTitle, premium && styles.planTitleOn]}>{premium ? (trial ? 'Premium · first day' : 'Premium') : 'Get Premium'}</Text>
              <Text style={[styles.planText, premium && styles.planTextOn]} numberOfLines={1}>
                {planLine}
              </Text>
            </View>
            {premium ? (
              <Icon name="chevron-right" size={18} color={darkThemeColors.textMuted} />
            ) : (
              <View style={styles.planCta}>
                <Text style={styles.planCtaText}>{planCtaText}</Text>
              </View>
            )}
          </Pressable>
        </View>

        <SectionLabel>Notifications</SectionLabel>
        <ListGroup>
          <ListRow
            icon="chat"
            title="They can text you first"
            subtitle="Now and then, when they have something to say"
            accessory="switch"
            switchValue={notifPrefs?.proactivityEnabled ?? true}
            onSwitch={(v) => void setNotif({ proactivityEnabled: v })}
            disabled={!notifPrefs}
          />
          <ListRow
            icon="moon"
            title="Quiet hours"
            subtitle={`No notifications ${notifPrefs?.quietHoursStart ?? '22:30'}–${notifPrefs?.quietHoursEnd ?? '08:00'}`}
            accessory="switch"
            switchValue={notifPrefs?.quietHoursEnabled ?? true}
            onSwitch={(v) => void setNotif({ quietHoursEnabled: v })}
            disabled={!notifPrefs}
          />
        </ListGroup>

        <SectionLabel>Settings</SectionLabel>
        <ListGroup>
          {ROWS.map((r) => (
            <ListRow key={r.route} icon={r.icon} title={r.title} subtitle={r.subtitle} onPress={() => navigation.navigate(r.route as never)} />
          ))}
        </ListGroup>

        <ListGroup style={styles.signOutGroup}>
          <ListRow title="Sign out" accessory="none" destructive onPress={signOut} />
        </ListGroup>
        <Text style={styles.version}>Loveek v{APP_VERSION}</Text>
      </ScrollView>

      <CoinStoreSheet visible={coinStoreOpen} onClose={() => setCoinStoreOpen(false)} />

      {/* Edit name */}
      <Modal visible={editing} transparent animationType="fade" onRequestClose={() => setEditing(false)}>
        <Pressable style={styles.backdrop} onPress={() => setEditing(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <View style={styles.grab} />
            <Text style={styles.sheetTitle}>What should they call you?</Text>
            <Text style={styles.sheetSub}>Everyone you talk to will use this name.</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              autoFocus
              maxLength={50}
              placeholder="Your name"
              placeholderTextColor={darkThemeColors.textMuted}
              style={styles.input}
              selectionColor={darkThemeColors.textPrimary}
              returnKeyType="done"
              onSubmitEditing={() => void saveName()}
            />
            <View style={styles.sheetActions}>
              <Button label="Cancel" variant="secondary" style={styles.flex} onPress={() => setEditing(false)} />
              <Button label={saving ? 'Saving…' : 'Save'} style={styles.flex} disabled={saving || !name.trim()} isLoading={saving} onPress={() => void saveName()} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: darkThemeColors.background },
  content: { paddingHorizontal: layout.gutter, width: '100%', maxWidth: 640, alignSelf: 'center' },
  flex: { flex: 1 },
  screenTitle: { ...typography.display, color: darkThemeColors.textPrimary, marginBottom: 16 },

  card: { backgroundColor: darkThemeColors.surface, borderRadius: radius.xxl, padding: 16, gap: 14 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { ...typography.title, color: darkThemeColors.textPrimary },
  email: { ...typography.footnote, color: darkThemeColors.textSecondary, marginTop: 2 },
  editBtn: { paddingHorizontal: 14, height: 32, borderRadius: 16, borderWidth: 1, borderColor: darkThemeColors.borderStrong, justifyContent: 'center' },
  editText: { fontSize: 13, fontWeight: '700', color: darkThemeColors.textPrimary },
  stats: { flexDirection: 'row', gap: 8 },

  plan: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.lg, padding: 14, backgroundColor: darkThemeColors.accent },
  planOn: { backgroundColor: darkThemeColors.surfaceElevated },
  planTitle: { ...typography.headline, color: darkThemeColors.accentText },
  planTitleOn: { color: darkThemeColors.textPrimary },
  planText: { ...typography.footnote, color: 'rgba(0,0,0,0.6)', marginTop: 1 },
  planTextOn: { color: darkThemeColors.textSecondary },
  planCta: { backgroundColor: darkThemeColors.background, borderRadius: 999, paddingHorizontal: 12, height: 32, justifyContent: 'center' },
  planCtaText: { fontSize: 13, fontWeight: '800', color: darkThemeColors.textPrimary },
  pressed: { opacity: 0.85 },

  signOutGroup: { marginTop: 24 },
  version: { ...typography.caption, color: darkThemeColors.textMuted, textAlign: 'center', marginTop: 16 },

  backdrop: { flex: 1, backgroundColor: darkThemeColors.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: darkThemeColors.surface,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: 20,
    paddingBottom: 28,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  grab: { width: 40, height: 4, borderRadius: 2, backgroundColor: darkThemeColors.borderStrong, alignSelf: 'center', marginBottom: 18 },
  sheetTitle: { ...typography.title, color: darkThemeColors.textPrimary },
  sheetSub: { ...typography.footnote, color: darkThemeColors.textSecondary, marginTop: 4 },
  input: {
    marginTop: 18,
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: darkThemeColors.borderStrong,
    backgroundColor: darkThemeColors.surfaceElevated,
    paddingHorizontal: 14,
    color: darkThemeColors.textPrimary,
    fontSize: 16,
  },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
});
