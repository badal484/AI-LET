import React, { useCallback } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { ConversationSummary } from '@ai-companion/types';
import { ConversationApi } from '../../services/api/conversationApi.js';
import type { RootStackParamList } from '../../navigation/types.js';
import { FallbackImage } from '../common/FallbackImage.js';
import { PressableScale } from '../common/PressableScale.js';
import { thumb } from '../../utils/thumb.js';
import { darkThemeColors as C, layout } from '../../theme/index.js';

/** "Good evening" — by the phone's clock; late at night it's "Still up?". */
export function greetingFor(hour: number): string {
  if (hour >= 23 || hour < 4) return 'Still up? 🌙';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** The latest chats, newest first (shares the Chats tab's cached list: no extra request once it's loaded). */
export function useRecentChats(): ConversationSummary[] {
  const { data, refetch } = useQuery({
    queryKey: ['conversations', 'list'],
    queryFn: () => ConversationApi.listConversations({ limit: 50 }),
    staleTime: 30_000,
  });
  // Back on Home after a chat: show where they left off.
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  return (data?.items ?? [])
    .filter((c) => c.lastMessageAt && !c.id.startsWith('demo_'))
    .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
}

const SIZE = 60;

/**
 * Top of Home: the people you already talk to, one tap back into each chat. A white ring means they've
 * written to you and you haven't read it yet. Shown only once you've chatted with someone.
 */
export const RecentChatsRow: React.FC<{ chats: ConversationSummary[] }> = ({ chats }) => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  if (chats.length === 0) return null;

  const open = (c: ConversationSummary) =>
    navigation.navigate('Chat', {
      characterId: c.character.id,
      conversationId: c.id,
      characterName: c.character.name,
      characterAvatarUrl: c.character.avatarUrl,
    });

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chats.slice(0, 12).map((c) => {
        const unread = c.unreadCount > 0;
        const first = c.character.name.split(/\s+/)[0];
        return (
          <PressableScale
            key={c.id}
            onPress={() => open(c)}
            scaleTo={0.94}
            style={styles.item}
            accessibilityRole="button"
            accessibilityLabel={`Chat with ${c.character.name}${unread ? `, ${c.unreadCount} unread` : ''}`}
          >
            <View style={[styles.ring, unread && styles.ringOn]}>
              <FallbackImage uris={[thumb(c.character.avatarUrl, SIZE)]} name={c.character.name} style={styles.avatar} />
            </View>
            <Text style={[styles.name, unread && styles.nameOn]} numberOfLines={1}>
              {first}
            </Text>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
};

/** Kept for older imports: the greeting is now part of Home's header and the latest chats are a row. */
export const ContinueChatCard: React.FC = () => <RecentChatsRow chats={useRecentChats()} />;

const styles = StyleSheet.create({
  row: { paddingHorizontal: layout.gutter, gap: 14, paddingTop: 4, paddingBottom: 4 },
  item: { alignItems: 'center', width: SIZE + 6 },
  ring: {
    width: SIZE + 6,
    height: SIZE + 6,
    borderRadius: (SIZE + 6) / 2,
    padding: 3,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  ringOn: { borderColor: C.textPrimary },
  avatar: { width: SIZE - 4, height: SIZE - 4, borderRadius: SIZE / 2, backgroundColor: C.surfaceElevated },
  name: { marginTop: 6, fontSize: 12, color: C.textSecondary, maxWidth: SIZE + 6 },
  nameOn: { color: C.textPrimary, fontWeight: '700' },
});
