import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  TextInput,
  StatusBar,
  Modal,
  TouchableWithoutFeedback,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTypingStore } from '../../stores/typingStore.js';
import type { StackNavigationProp } from '@react-navigation/stack';
import { ConversationApi } from '../../services/api/conversationApi.js';
import type { ConversationSummary } from '@ai-companion/types';
import type { RootStackParamList } from '../../navigation/types.js';
import {
  Skeleton,
  EmptyState,
  Icon,
  PressableScale,
  Chip,
  ChipRow,
  ScreenHeader,
} from '../../components/common/index.js';
import { SwipeRow } from '../../components/common/SwipeRow.js';
import { FallbackImage } from '../../components/common/FallbackImage.js';
import { AppAlert } from '../../components/common/AppDialog.js';
import { thumb } from '../../utils/thumb.js';
import { darkThemeColors as C, layout, typography } from '../../theme/index.js';
import { FadeIn } from '../../components/common/FadeIn.js';

import { ApiClient } from '../../services/api/client.js';
import { SecureAuthStorage } from '../../services/auth/SecureAuthStorage.js';
import { chatListTime } from '../../utils/chatDates.js';
import { ToastService } from '../../components/common/Toast.js';
import { prefetchImages } from '../../utils/thumb.js';

type NavigationProp = StackNavigationProp<RootStackParamList>;

const CATEGORY_LABELS: Record<string, string> = {
  love: 'Love',
  romance: 'Love',
  astrology: 'Astrology',
  'learn-earn': 'Learn & Earn',
  learn_earn: 'Learn & Earn',
  friendship: 'Friends',
  friends: 'Friends',
  health: 'Health',
  coaching: 'Coaching',
  wisdom: 'Mentors',
  professionals: 'Pros',
  neighbours: 'Neighbours',
};
const categoryLabel = (slug: string) =>
  CATEGORY_LABELS[slug] ?? slug.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

export const ConversationsScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<string>('all');
  const [actionSheetItem, setActionSheetItem] = useState<ConversationSummary | null>(null);

  const handleChatActions = (item: ConversationSummary) => {
    setActionSheetItem(item);
  };

  const executeDeleteChat = async (item: ConversationSummary) => {
    try {
      if (!item.id.startsWith('demo_')) {
        await ConversationApi.clearChat(item.id, true);
      }
      queryClient.removeQueries({ queryKey: ['messages', item.id] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      ToastService.show({ message: 'Chat deleted.', type: 'info', duration: 2000 });
    } catch {
      ToastService.show({
        message: 'Could not delete the chat. Try again.',
        type: 'error',
        duration: 2500,
      });
    }
  };

  const executeStartFresh = async (item: ConversationSummary) => {
    const name = item.character.name;
    try {
      if (!item.id.startsWith('demo_')) {
        await ConversationApi.startFresh(item.id);
      }
      queryClient.removeQueries({ queryKey: ['messages', item.id] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      ToastService.show({
        message: `${name} has forgotten everything.`,
        type: 'info',
        duration: 2500,
      });
    } catch {
      ToastService.show({
        message: 'Could not start fresh. Try again.',
        type: 'error',
        duration: 2500,
      });
    }
  };

  const confirmDelete = (item: ConversationSummary) =>
    AppAlert.alert(`Delete your chat with ${item.character.name}?`, 'The messages are removed from this chat.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void executeDeleteChat(item) },
    ]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['conversations', 'list'],
    queryFn: async () => {
      const session = await SecureAuthStorage.getSession();
      if (session?.accessToken) {
        ApiClient.setAuthToken(session.accessToken);
      }
      return ConversationApi.listConversations({ limit: 50 });
    },
    retry: 1,
  });
  // Coming back to Chats (e.g. from a chat that got a reply after you left): show the latest.
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const queryClient = useQueryClient();

  const prefetchConversation = (conversation: ConversationSummary) => {
    if (conversation.id.startsWith('demo_')) return;
    queryClient.prefetchQuery({
      queryKey: ['conversation', conversation.id],
      queryFn: () => ConversationApi.getConversation(conversation.id),
      staleTime: 30_000,
    });
    queryClient.prefetchInfiniteQuery({
      queryKey: ['messages', conversation.id],
      queryFn: ({ pageParam }) =>
        ConversationApi.getMessages(conversation.id, {
          cursor: pageParam as string | undefined,
          limit: 30,
          direction: 'before',
        }),
      initialPageParam: undefined as string | undefined,
      staleTime: 30_000,
    });
  };

  const handleOpenConversation = (conversation: ConversationSummary) => {
    prefetchConversation(conversation);
    navigation.navigate('Chat', {
      characterId: conversation.character.id,
      conversationId: conversation.id.startsWith('demo_') ? undefined : conversation.id,
      characterName: conversation.character.name,
      characterAvatarUrl: conversation.character.avatarUrl,
    });
  };

  const listItems = data?.items || [];

  React.useEffect(() => {
    if (listItems.length > 0) {
      prefetchImages(listItems.map(c => c.character?.avatarUrl), 48);
    }
  }, [listItems]);

  const categories = Array.from(new Set(listItems.map(i => (i.character.category || '').toLowerCase()).filter(Boolean)));
  const unreadTotal = listItems.filter(i => i.unreadCount > 0).length;

  const filteredItems = listItems.filter(item => {
    if (filter === 'unread' && !(item.unreadCount > 0)) return false;
    if (filter !== 'all' && filter !== 'unread' && (item.character.category || '').toLowerCase() !== filter) return false;
    if (!searchQuery.trim()) return true;
    const nameMatch = item.character.name.toLowerCase().includes(searchQuery.toLowerCase());
    const snippetMatch = (item.lastMessageSnippet || '')
      .toLowerCase()
      .includes(searchQuery.toLowerCase());
    return nameMatch || snippetMatch;
  });

  const formatDisplayTime = (isoString?: string | null) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

      if (diffDays === 0) {
        return date
          .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })
          .toLowerCase();
      }
      if (diffDays === 1) return 'Yesterday';
      if (diffDays < 7) {
        return date.toLocaleDateString([], { weekday: 'short' });
      }
      return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch {
      return chatListTime(isoString);
    }
  };

  // Live: which characters are typing right now (shown instead of the last message, like WhatsApp).
  const typingNow = useTypingStore(st => st.typing);
  // The spinner only for a pull-to-refresh; live and on-return updates happen quietly in place.
  const [pulling, setPulling] = useState(false);
  const onPull = async () => {
    setPulling(true);
    await refetch().catch(() => undefined);
    setPulling(false);
  };

  const renderConversationItem = ({
    item,
    index,
  }: {
    item: ConversationSummary;
    index: number;
  }) => {
    const timeDisplay = formatDisplayTime(item.lastMessageAt);
    const hasUnread = item.unreadCount > 0;

    return (
      <FadeIn index={index}>
        <SwipeRow actionLabel="Delete" onAction={() => confirmDelete(item)}>
          <PressableScale
            style={styles.itemContainer}
            scaleTo={0.985}
            onPressIn={() => prefetchConversation(item)}
            onPress={() => handleOpenConversation(item)}
            onLongPress={() => handleChatActions(item)}
            accessibilityRole="button"
            accessibilityLabel={`Chat with ${item.character.name}${hasUnread ? `, ${item.unreadCount} unread` : ''}: ${item.lastMessageSnippet || ''}`}
            accessibilityHint="Swipe left to delete, long press for more options"
          >
            <FallbackImage uris={[thumb(item.character.avatarUrl, 56)]} name={item.character.name} style={styles.avatar} />

            <View style={styles.contentContainer}>
              <View style={styles.topRow}>
                <Text style={[styles.characterName, hasUnread && styles.characterNameUnread]} numberOfLines={1}>
                  {item.character.name}
                </Text>
                <Text style={[styles.timestamp, hasUnread && styles.timestampUnread]}>{timeDisplay}</Text>
              </View>

              <View style={styles.bottomRow}>
                {typingNow[item.id] ? (
                  <Text style={[styles.snippet, styles.snippetTyping]} numberOfLines={1}>
                    typing…
                  </Text>
                ) : (
                  <Text style={[styles.snippet, hasUnread && styles.snippetUnread]} numberOfLines={1}>
                    {(item.lastMessageSnippet || 'Say hi 👋').replace(/^\[Sent a Gift: (\S+)\s+(.+?)\]?$/u, '$1 Sent a $2')}
                  </Text>
                )}
                {hasUnread && (
                  <View style={styles.badgeCircle}>
                    <Text style={styles.badgeText}>{item.unreadCount > 99 ? '99+' : item.unreadCount}</Text>
                  </View>
                )}
              </View>
            </View>
          </PressableScale>
        </SwipeRow>
      </FadeIn>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" />
      <ScreenHeader title="Chats" />

      {listItems.length > 0 && (
        <>
          <View style={styles.searchBox}>
            <Icon name="search" size={16} color={C.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search chats"
              placeholderTextColor={C.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
              accessibilityLabel="Search chats"
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={10} accessibilityLabel="Clear search">
                <Icon name="close" size={16} color={C.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>
          <ChipRow style={styles.filters}>
            <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
            <Chip label={unreadTotal ? `Unread · ${unreadTotal}` : 'Unread'} selected={filter === 'unread'} onPress={() => setFilter('unread')} />
            {categories.length > 1 &&
              categories.map(cat => (
                <Chip key={cat} label={categoryLabel(cat)} selected={filter === cat} onPress={() => setFilter(cat)} />
              ))}
          </ChipRow>
        </>
      )}

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <Skeleton.Card height={72} />
          <Skeleton.Card height={72} />
          <Skeleton.Card height={72} />
          <Skeleton.Card height={72} />
        </View>
      ) : isError ? (
        <EmptyState
          icon="warning"
          title="Couldn't load your chats"
          description="Check your internet and try again."
          actionLabel="Try again"
          onAction={() => refetch()}
        />
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={item => item.id}
          renderItem={renderConversationItem}
          extraData={typingNow}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={9}
          removeClippedSubviews={true}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + layout.tabBarClearance }]}
          refreshControl={
            <RefreshControl
              refreshing={pulling}
              onRefresh={() => void onPull()}
              tintColor={C.textPrimary}
            />
          }
          ListEmptyComponent={
            searchQuery.trim() || filter !== 'all' ? (
              <Text style={styles.noMatch}>{searchQuery.trim() ? `No chats match “${searchQuery.trim()}”` : 'Nothing here right now'}</Text>
            ) : (
              <EmptyState
                icon="chat"
                title="No chats yet"
                description="Pick someone on Home and say hi — your chats will show up here."
                actionLabel="Find someone to talk to"
                onAction={() => navigation.navigate('MainTabs', { screen: 'Home' })}
              />
            )
          }
        />
      )}

      {/* Ultra-Simple Clean Dark Action Dialog */}
      <Modal
        visible={!!actionSheetItem}
        transparent
        animationType="fade"
        onRequestClose={() => setActionSheetItem(null)}
      >
        <TouchableWithoutFeedback onPress={() => setActionSheetItem(null)}>
          <View style={styles.simpleBackdrop}>
            <TouchableWithoutFeedback>
              <View style={styles.simpleCard}>
                {actionSheetItem && (
                  <>
                    <Text style={styles.simpleTitle}>{actionSheetItem.character.name}</Text>

                    <TouchableOpacity
                      style={styles.simpleRow}
                      activeOpacity={0.7}
                      onPress={() => {
                        const item = actionSheetItem;
                        setActionSheetItem(null);
                        executeStartFresh(item);
                      }}
                    >
                      <Text style={styles.simpleRowText}>
                        Start fresh with {actionSheetItem.character.name}
                      </Text>
                    </TouchableOpacity>

                    <View style={styles.simpleDivider} />

                    <TouchableOpacity
                      style={styles.simpleRow}
                      activeOpacity={0.7}
                      onPress={() => {
                        const item = actionSheetItem;
                        setActionSheetItem(null);
                        executeDeleteChat(item);
                      }}
                    >
                      <Text style={[styles.simpleRowText, { color: C.danger }]}>Delete chat</Text>
                    </TouchableOpacity>

                    <View style={styles.simpleDivider} />

                    <TouchableOpacity
                      style={styles.simpleRow}
                      activeOpacity={0.7}
                      onPress={() => setActionSheetItem(null)}
                    >
                      <Text style={styles.simpleCancelText}>Cancel</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    marginHorizontal: layout.gutter,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderSubtle,
  },
  searchInput: { flex: 1, color: C.textPrimary, fontSize: 15, paddingVertical: 0 },
  filters: { flexGrow: 0, marginTop: 12, marginBottom: 6 },
  loadingContainer: { padding: layout.gutter, gap: 12 },
  listContent: { paddingTop: 4, maxWidth: 720, width: '100%', alignSelf: 'center' },
  itemContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.gutter,
    paddingVertical: 10,
    gap: 14,
    backgroundColor: C.background,
  },
  avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: C.surfaceElevated },
  contentContainer: { flex: 1, minWidth: 0 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  characterName: { ...typography.headline, fontSize: 16, flexShrink: 1, color: C.textPrimary },
  characterNameUnread: { fontWeight: '800' },
  timestamp: { fontSize: 12, color: C.textMuted },
  timestampUnread: { color: C.textPrimary, fontWeight: '700' },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  snippet: { flex: 1, fontSize: 14, color: C.textSecondary },
  snippetUnread: { color: C.textPrimary, fontWeight: '600' },
  snippetTyping: { color: C.online, fontStyle: 'italic' },
  badgeCircle: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: C.accentText, fontSize: 11, fontWeight: '800' },
  noMatch: { ...typography.footnote, color: C.textSecondary, textAlign: 'center', marginTop: 40 },

  simpleBackdrop: { flex: 1, backgroundColor: C.overlay, justifyContent: 'flex-end' },
  simpleCard: {
    backgroundColor: C.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 18,
    paddingBottom: 28,
    paddingHorizontal: layout.gutter,
    borderWidth: 1,
    borderColor: C.border,
  },
  simpleTitle: { ...typography.headline, color: C.textPrimary, textAlign: 'center', marginBottom: 10 },
  simpleRow: { paddingVertical: 16, alignItems: 'center' },
  simpleRowText: { fontSize: 16, fontWeight: '600', color: C.textPrimary },
  simpleDivider: { height: 1, backgroundColor: C.borderSubtle },
  simpleCancelText: { fontSize: 16, fontWeight: '600', color: C.textSecondary },
});
