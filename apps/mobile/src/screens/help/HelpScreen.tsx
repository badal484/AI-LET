import React, { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Chip, Icon, ScreenHeader, SectionLabel, Skeleton, ToastService } from '../../components/common/index.js';
import { api } from '../../services/api/client.js';
import { Realtime } from '../../services/realtime/RealtimeClient.js';
import { darkThemeColors, spacing, radius } from '../../theme/index.js';
import { LEGAL_URLS } from '../../config/appInfo.js';
import { inIndia } from '../../utils/region.js';

/**
 * Help & contact us: quick answers, a message to the team, and their replies (admin console → Support).
 * A reply also arrives as a notification that opens this screen; the list refreshes live.
 */

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: 'How many messages can I send?',
    a: inIndia()
      ? 'Premium gives you up to 150 messages a day with everyone; they refill at midnight. Your first day is ₹1, then ₹499 a month. Need more on a busy day? Extra messages cost 2 coins each — 100 coins (₹49) gives you 50 more.'
      : 'Premium gives you up to 150 messages a day with everyone; they refill at midnight your time. Need more on a busy day? Extra messages cost 2 coins each — 100 coins gives you 50 more. Prices are shown in your currency in the app.',
  },
  {
    q: 'How do I cancel Premium?',
    a: 'Open the Play Store → your profile photo → Payments & subscriptions → Subscriptions → Loveek → Cancel. Premium stays on until the end of the period you paid for.',
  },
  {
    q: 'Are they real people?',
    a: 'No — everyone here is made with AI, each with their own life, story and way of talking, and they remember what you share. No real person reads or writes your chats.',
  },
  {
    q: 'Is my chat private?',
    a: 'Yes. Your chats are only for you. Our team never reads them, except for a safety review when something serious is reported, and that is logged. You can delete your account in Profile → Privacy & account, and ask us for a copy of your data below (Get a copy of my data).',
  },
  {
    q: 'How do I make them forget something?',
    a: 'Go to Profile → Privacy & account → Make everyone forget me. Everyone forgets what they remembered about you; your chats stay.',
  },
  {
    q: 'I am going through something really hard',
    a: 'You matter. If you are in danger or thinking of hurting yourself, please call 112 now, or Tele-MANAS on 14416 (free, any time, in many languages).',
  },
];

const TOPICS: Array<{ id: string; label: string }> = [
  { id: 'payment', label: 'Payment' },
  { id: 'account', label: 'Account' },
  { id: 'bug', label: 'Something broken' },
  { id: 'feedback', label: 'Idea / feedback' },
  { id: 'data_copy', label: 'Get a copy of my data' },
  { id: 'delete_data', label: 'Delete my data' },
  { id: 'other', label: 'Other' },
];
const TOPIC_LABEL = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));

interface SupportItem {
  id: string;
  topic: string;
  message: string;
  status: 'open' | 'answered' | 'closed';
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
}

const when = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const HelpScreen: React.FC = () => {
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<number | null>(null);
  const [topic, setTopic] = useState('other');
  const [message, setMessage] = useState('');

  const { data: mine, isLoading } = useQuery({
    queryKey: ['support', 'mine'],
    queryFn: async () => (await api.get('/support')).data.data as SupportItem[],
  });

  // A team reply arrives as a notification: show it here right away.
  useEffect(() => Realtime.on((e) => e.type === 'notification.new' && void queryClient.invalidateQueries({ queryKey: ['support', 'mine'] })), [queryClient]);

  const send = useMutation({
    mutationFn: async () => (await api.post('/support', { topic, message: message.trim() })).data.data,
    onSuccess: () => {
      setMessage('');
      ToastService.show({ message: 'Sent. We usually reply within a day.', type: 'success', duration: 3000 });
      void queryClient.invalidateQueries({ queryKey: ['support', 'mine'] });
    },
    onError: (err: { message?: string }) => ToastService.show({ message: err?.message || 'Could not send. Please try again.', type: 'error', duration: 3500 }),
  });

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
      <ScreenHeader title="Help & contact us" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <SectionLabel>Quick answers</SectionLabel>
        <View style={styles.card}>
          {FAQ.map((f, i) => (
            <View key={f.q} style={[styles.faq, i > 0 && styles.divider]}>
              <Pressable onPress={() => setOpen(open === i ? null : i)} style={styles.faqQ} accessibilityRole="button" accessibilityState={{ expanded: open === i }}>
                <Text style={styles.faqQText}>{f.q}</Text>
                <Icon name={open === i ? 'chevron-up' : 'chevron-down'} size={16} color={darkThemeColors.textMuted} />
              </Pressable>
              {open === i && (
                <Text style={styles.faqA}>
                  {f.a}
                  {i === FAQ.length - 1 && (
                    <Text style={styles.link} onPress={() => Linking.openURL('tel:14416').catch(() => undefined)}>
                      {'\n'}Call 14416
                    </Text>
                  )}
                </Text>
              )}
            </View>
          ))}
        </View>

        <SectionLabel>Message the team</SectionLabel>
        <View style={styles.card}>
          <View style={styles.chips}>
            {TOPICS.map((t) => (
              <Chip key={t.id} label={t.label} selected={topic === t.id} onPress={() => setTopic(t.id)} />
            ))}
          </View>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="Tell us what happened — the more detail, the faster we can help."
            placeholderTextColor={darkThemeColors.textMuted}
            multiline
            maxLength={2000}
            style={styles.input}
          />
          <Button label={send.isPending ? 'Sending…' : 'Send'} variant="primary" size="md" fullWidth disabled={send.isPending || message.trim().length < 3} onPress={() => send.mutate()} />
          <Text style={styles.note}>We reply here and send you a notification.</Text>
        </View>

        {(isLoading || (mine && mine.length > 0)) && <SectionLabel>Your messages</SectionLabel>}
        {isLoading && <Skeleton height={96} borderRadius={18} />}
        {mine?.map((m) => (
          <View key={m.id} style={styles.card}>
            <View style={styles.msgHead}>
              <Text style={styles.msgTopic}>{TOPIC_LABEL[m.topic] ?? 'Other'}</Text>
              <Text style={[styles.status, m.status === 'answered' && styles.statusAnswered]}>
                {m.status === 'open' ? 'Waiting for a reply' : m.status === 'answered' ? 'Replied' : 'Closed'}
              </Text>
            </View>
            <Text style={styles.msgText}>{m.message}</Text>
            <Text style={styles.msgWhen}>{when(m.createdAt)}</Text>
            {m.reply && (
              <View style={styles.reply}>
                <Text style={styles.replyFrom}>Loveek team{m.repliedAt ? ` · ${when(m.repliedAt)}` : ''}</Text>
                <Text style={styles.replyText}>{m.reply}</Text>
              </View>
            )}
          </View>
        ))}
        <View style={legalLinks.row}>
          <Text style={legalLinks.link} onPress={() => Linking.openURL(LEGAL_URLS.privacy).catch(() => undefined)}>Privacy policy</Text>
          <Text style={legalLinks.dot}>·</Text>
          <Text style={legalLinks.link} onPress={() => Linking.openURL(LEGAL_URLS.terms).catch(() => undefined)}>Terms of use</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 260 },
  container: { flex: 1, backgroundColor: darkThemeColors.background },
  header: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  headerInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, maxWidth: 640, width: '100%', alignSelf: 'center' },
  headerTitle: { color: darkThemeColors.textPrimary, fontSize: 20, fontWeight: '700' },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl ?? 48, gap: spacing.md, maxWidth: 640, width: '100%', alignSelf: 'center' },
  section: { color: darkThemeColors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginTop: spacing.sm },
  card: { backgroundColor: darkThemeColors.surface, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  faq: { paddingVertical: 2 },
  divider: { borderTopWidth: 1, borderTopColor: darkThemeColors.border, paddingTop: spacing.sm },
  faqQ: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingVertical: 6 },
  faqQText: { color: darkThemeColors.textPrimary, fontSize: 15, fontWeight: '600', flex: 1 },
  faqA: { color: darkThemeColors.textSecondary, fontSize: 14, lineHeight: 20, paddingBottom: 6 },
  link: { color: darkThemeColors.textPrimary, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: darkThemeColors.border },
  chipOn: { borderColor: darkThemeColors.borderStrong, backgroundColor: darkThemeColors.accentMuted },
  chipText: { color: darkThemeColors.textSecondary, fontSize: 13 },
  chipTextOn: { color: darkThemeColors.textPrimary, fontWeight: '600' },
  input: {
    minHeight: 110,
    textAlignVertical: 'top',
    color: darkThemeColors.textPrimary,
    backgroundColor: darkThemeColors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: darkThemeColors.border,
    padding: spacing.md,
    fontSize: 15,
  },
  note: { color: darkThemeColors.textMuted, fontSize: 12, textAlign: 'center' },
  msgHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  msgTopic: { color: darkThemeColors.textPrimary, fontSize: 14, fontWeight: '700' },
  status: { color: darkThemeColors.warning, fontSize: 12, fontWeight: '600' },
  statusAnswered: { color: darkThemeColors.success },
  msgText: { color: darkThemeColors.textSecondary, fontSize: 14, lineHeight: 20 },
  msgWhen: { color: darkThemeColors.textMuted, fontSize: 12 },
  reply: { marginTop: 4, borderRadius: 12, padding: spacing.md, backgroundColor: darkThemeColors.accentMuted, gap: 4 },
  replyFrom: { color: darkThemeColors.textPrimary, fontSize: 12, fontWeight: '700' },
  replyText: { color: darkThemeColors.textPrimary, fontSize: 14, lineHeight: 20 },
});

const legalLinks = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 8 },
  link: { color: darkThemeColors.textMuted, fontSize: 13, textDecorationLine: 'underline' },
  dot: { color: darkThemeColors.textMuted, fontSize: 13 },
});
