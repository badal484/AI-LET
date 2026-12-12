import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  FlatList,
  Keyboard,
  Platform,
  ActivityIndicator,
  StyleSheet,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Modal,
  StatusBar,
  TouchableWithoutFeedback,
  AppState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from '@react-navigation/native';
import type { StackScreenProps } from '@react-navigation/stack';
import type { RootStackParamList } from '../../navigation/types.js';
import { ConversationApi } from '../../services/api/conversationApi.js';
import { DiscoveryApi } from '../../services/api/discoveryApi.js';
import { ChatStreamClient } from '../../services/api/chatStreamClient.js';
import { feedbackApi } from '../../services/api/feedbackApi.js';
import { RelationshipApi } from '../../services/api/relationshipApi.js';
import { billingApi } from '../../services/api/billingApi.js';
import { ModerationApi } from '../../services/api/moderationApi.js';
import {
  Avatar,
  MessageBubble,
  Banner,
  Skeleton,
  ToastService,
  Icon,
} from '../../components/common/index.js';
import { MessageFeedbackModal } from '../../components/chat/MessageFeedbackModal.js';
import { spacing } from '../../theme/index.js';
import type { ChatMessageItem, ConversationDetail } from '@ai-companion/types';
import { isDateDivider, withDateDividers, type DateDivider } from '../../utils/chatDates.js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { looksLikeRealHelp, mayAskHelpful } from '../../utils/feedbackPrompt.js';
import type { CharacterReportCreateInput } from '@ai-companion/validation';
import { PushPrimer } from '../../components/PushPrimer.js';
import { PushService } from '../../services/push/PushService.js';
import { useTypingStore } from '../../stores/typingStore.js';
import { mergeChatMessages } from '../../utils/mergeChatMessages.js';
import { tapFeedback } from '../../utils/motion.js';
import { ComposerActionButton } from '../../components/chat/ComposerActionButton.js';
import { GiftBurst } from '../../components/chat/GiftBurst.js';
import { CoinStoreSheet } from '../../components/billing/CoinStoreSheet.js';
import { GiftsApi, type GiftItem } from '../../services/api/giftsApi.js';
import { ListGroup, ListRow, ProgressBar, SectionLabel } from '../../components/common/Kit.js';
import { ChatBackdrop } from '../../components/chat/ChatBackdrop.js';

import { darkThemeColors } from '../../theme/index.js';
/** The "…" typing bubble's timestamp: fixed, so it doesn't count as a new message every render. */
const TYPING_AT = new Date(0).toISOString();

type ChatScreenProps = StackScreenProps<RootStackParamList, 'Chat'>;

const getStageDetails = (stage?: string) => {
  switch (stage) {
    case 'STRANGER':
      return {
        label: 'First Spark',
        icon: '🌱',
        level: 'Lvl 1',
        description: 'You are just getting to know each other. Keep chatting to build comfort and familiarity.',
      };
    case 'ACQUAINTANCE':
      return {
        label: 'Casual Friends',
        icon: '💬',
        level: 'Lvl 2',
        description: 'A friendly rapport is developing. You communicate easily with mutual comfort.',
      };
    case 'FRIEND':
      return {
        label: 'Close Friends',
        icon: '🌟',
        level: 'Lvl 3',
        description: 'Strong trust and warm affinity. Conversations are relaxed, open, and authentic.',
      };
    case 'CLOSE_FRIEND':
      return {
        label: 'Close',
        icon: '✨',
        level: 'Lvl 4',
        description: 'A deep emotional connection with high comfort, care, and mutual vulnerability.',
      };
    case 'CONFIDANT':
      return {
        label: 'Trusted Confidant',
        icon: '💫',
        level: 'Lvl 5',
        description: 'Profound mutual understanding and unconditional emotional support.',
      };
    case 'ROMANTIC_PARTNER':
      return {
        label: 'Romantic Partner',
        icon: '💖',
        level: 'Lvl 6',
        description: 'A devoted romantic bond with heartfelt closeness and tender affection.',
      };
    default:
      return {
        label: 'First Spark',
        icon: '🌱',
        level: 'Lvl 1',
        description: 'Enjoying meaningful conversations and getting to know each other.',
      };
  }
};

const VIRTUAL_GIFTS = [
  { id: 'rose', name: 'Red Rose', icon: '🌹', coins: 10, prompt: '[Sent a Gift: 🌹 Red Rose]' },
  {
    id: 'coffee',
    name: 'Hot Coffee',
    icon: '☕',
    coins: 25,
    prompt: '[Sent a Gift: ☕ Hot Coffee]',
  },
  {
    id: 'chocolates',
    name: 'Chocolates',
    icon: '🍫',
    coins: 50,
    prompt: '[Sent a Gift: 🍫 Box of Belgian Chocolates]',
  },
  {
    id: 'teddy',
    name: 'Teddy Bear',
    icon: '🧸',
    coins: 100,
    prompt: '[Sent a Gift: 🧸 Fluffy Teddy Bear]',
  },
  {
    id: 'star',
    name: 'Cosmic Star',
    icon: '✨',
    coins: 200,
    prompt: '[Sent a Gift: ✨ Glowing Celestial Star]',
  },
  {
    id: 'ring',
    name: 'Diamond Ring',
    icon: '💍',
    coins: 500,
    prompt: '[Sent a Gift: 💍 Sparkling Diamond Ring]',
  },
];

const REPORT_REASONS: Array<{ key: CharacterReportCreateInput['reasonCode']; label: string }> = [
  { key: 'HARASSMENT', label: 'Harassment or Inappropriate Tone' },
  { key: 'SEXUAL_CONTENT', label: 'Explicit Content Violation' },
  { key: 'UNSAFE', label: 'Unsafe / Distress Emergency' },
  { key: 'IMPERSONATION', label: 'Impersonation or Deception' },
  { key: 'OTHER', label: 'Other Safety Concern' },
];

export const ChatScreen: React.FC<ChatScreenProps> = ({ route, navigation }) => {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const {
    characterId,
    conversationId: initialConversationId,
    initialPrompt,
    characterName: routeCharacterName,
    characterAvatarUrl: routeCharacterAvatarUrl,
    characterSlug: routeCharacterSlug,
  } = route.params;

  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    initialConversationId || null,
  );
  const [inputText, setInputText] = useState(initialPrompt || '');
  const [optimisticMessages, setOptimisticMessages] = useState<ChatMessageItem[]>([]);
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const [isGiftModalVisible, setIsGiftModalVisible] = useState(false);
  const [giftBurst, setGiftBurst] = useState({ emoji: '🎁', key: 0 });
  const [coinStore, setCoinStore] = useState<{ visible: boolean; reason?: string }>({ visible: false });
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [chatConfirmModal, setChatConfirmModal] = useState<'clear' | 'start_fresh' | null>(null);
  const [isBondModalVisible, setIsBondModalVisible] = useState(false);
  const [isReportModalVisible, setIsReportModalVisible] = useState(false);
  const [reportReason, setReportReason] =
    useState<CharacterReportCreateInput['reasonCode']>('HARASSMENT');
  const [reportNotes, setReportNotes] = useState('');
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const flatListRef = useRef<FlatList<any>>(null);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, e => {
      setKeyboardHeight(e.endCoordinates.height);
      if (flatListRef.current) {
        setTimeout(() => {
          flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
        }, 60);
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Human-style turn state. Every message is stored server-side; this is only presentation.
  const [isTyping, setIsTyping] = useState(false);
  const [replyNotice, setReplyNotice] = useState<{ kind: 'delayed' | 'failed'; text: string } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const activeTurnsRef = useRef(0);
  const typingPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(
    () => () => {
      if (typingPollRef.current) clearInterval(typingPollRef.current);
    },
    [],
  );

  // 0. Fetch Character Profile (fallback for instant header rendering)
  const { data: characterProfile } = useQuery({
    queryKey: ['discovery', 'character', characterId],
    queryFn: () => DiscoveryApi.getCharacterProfile(characterId),
    enabled: Boolean(characterId),
    staleTime: 1000 * 60 * 10,
  });

  // 1. Resolve or Create Conversation
  const {
    data: conversation,
    isLoading: isConvLoading,
    isError: isConvError,
    refetch: refetchConversation,
  } = useQuery({
    queryKey: ['conversation', activeConversationId || characterId],
    queryFn: async (): Promise<ConversationDetail> => {
      if (activeConversationId) {
        return ConversationApi.getConversation(activeConversationId);
      }
      const created = await ConversationApi.createConversation(characterId);
      setActiveConversationId(created.id);
      return created;
    },
  });

  const effectiveConvId = conversation?.id || activeConversationId;
  // Live: she's typing a reply that started elsewhere (a background turn, another phone).
  const liveTyping = useTypingStore(st => Boolean(effectiveConvId && st.typing[effectiveConvId]));

  const characterName =
    conversation?.character?.name ||
    routeCharacterName ||
    characterProfile?.name ||
    'Ritika Sharma';

  const characterAvatarUrl =
    conversation?.character?.avatarUrl || routeCharacterAvatarUrl || characterProfile?.avatarUrl;

  const characterTagline =
    conversation?.character?.tagline ||
    characterProfile?.tagline ||
    'Ready to converse. Choose a starter below or ask anything.';

  // Experts (Learn & Earn, Health, Coaching, Astrology): a visible "Helpful? 👍 👎" under their latest answer.
  const characterCategory = String(
    (conversation?.character as { category?: string } | undefined)?.category ??
      (characterProfile as { category?: string } | undefined)?.category ??
      '',
  ).toLowerCase();
  const isExpert = ['learn-earn', 'health', 'coaching', 'astrology'].includes(characterCategory);
  const [ratedIds, setRatedIds] = useState<Set<string>>(() => new Set());
  // The answer currently showing "Helpful?" (the last message of a real-help answer), if any.
  const [helpfulId, setHelpfulId] = useState<string | null>(null);
  // WhatsApp-style reply: the message being replied to (shown above the typing box), and a quote's jump target.
  const [replyTarget, setReplyTarget] = useState<{ id: string; role: 'user' | 'assistant'; snippet: string } | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const characterEffectiveId: string =
    characterId || conversation?.character?.id || characterProfile?.id || '';

  const characterEffectiveSlug =
    routeCharacterSlug || conversation?.character?.slug || characterProfile?.slug;

  const companionFirstName = characterName.split(' ')[0] || 'They';

  // 2. Fetch Live Relationship State
  const { data: relationshipData, refetch: refetchRelationship } = useQuery({
    queryKey: ['relationship', characterId],
    queryFn: () => RelationshipApi.getRelationship(characterId),
    enabled: Boolean(characterId),
  });

  // 3. Fetch User Coin Wallet
  const { data: billingState, refetch: refetchBilling } = useQuery({
    queryKey: ['billing-state'],
    queryFn: () => billingApi.getMyBillingState(),
  });

  // 3b. Fetch Message Allowance & Limits
  const { data: allowance, refetch: refetchAllowance } = useQuery({
    queryKey: ['billing', 'allowance'],
    queryFn: () => billingApi.getAllowance(),
    staleTime: 15_000,
  });

  useFocusEffect(
    useCallback(() => {
      refetchAllowance();
      refetchBilling();
    }, [refetchAllowance, refetchBilling]),
  );

  // The gifts for this character (💋 for romance characters), prices, and their coins — fetched when the sheet opens.
  const { data: giftCatalog, refetch: refetchGifts } = useQuery({
    queryKey: ['gifts', effectiveConvId],
    queryFn: () => GiftsApi.list(effectiveConvId!),
    enabled: Boolean(effectiveConvId) && isGiftModalVisible,
    staleTime: 30_000,
  });
  const walletCoins = giftCatalog?.coins ?? billingState?.creditWallet?.availableBalance ?? 0;
  const giftsToShow: GiftItem[] = giftCatalog?.gifts ?? VIRTUAL_GIFTS.map(({ id, name, icon, coins }) => ({ id, name, icon, coins }));

  const sub = billingState?.subscription;
  const subStatus = String(sub?.status ?? '').toLowerCase();
  const isSubActive =
    Boolean(sub) &&
    ['active', 'trialing'].includes(subStatus) &&
    new Date(sub!.currentPeriodEnd).getTime() > Date.now();

  const isPremiumUser = Boolean(allowance?.premium) || isSubActive;
  const isLimitsEnforced = allowance?.enforced ?? true;

  const canSendMessage = useCallback(() => {
    if (!isLimitsEnforced) return true;
    if (isPremiumUser) {
      if (allowance && allowance.limit > 0 && allowance.used >= allowance.limit) {
        return walletCoins >= 10;
      }
      return true;
    }
    // Free user: strictly requires available daily messages or coins
    if (allowance) {
      const freeRemaining = Math.max(0, allowance.limit - allowance.used);
      if (freeRemaining > 0) return true;
      if (walletCoins >= 10) return true;
      return false;
    }
    // If not verified premium, block send by default (Option A: 0 free messages)
    return false;
  }, [isLimitsEnforced, isPremiumUser, allowance, walletCoins]);

  // 4. Fetch Messages with Infinite Cursor Pagination
  const {
    data: messagesData,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isPending: isMessagesPending,
    isError: isMessagesError,
    refetch: refetchMessages,
  } = useInfiniteQuery({
    queryKey: ['messages', effectiveConvId],
    queryFn: ({ pageParam }) =>
      ConversationApi.getMessages(effectiveConvId!, {
        cursor: pageParam,
        limit: 30,
        direction: 'before',
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: lastPage => lastPage.nextCursor || undefined,
    enabled: Boolean(effectiveConvId),
  });

  const serverMessages = messagesData?.pages.flatMap(page => page.items) || [];
  const serverMessageIds = new Set(serverMessages.map(m => m.id));
  const serverClientRequestIds = new Set(
    serverMessages.map(m => m.clientRequestId).filter(Boolean),
  );
  const pendingOptimistic = optimisticMessages.filter(
    m => !serverMessageIds.has(m.id) && !serverClientRequestIds.has(m.clientRequestId),
  );
  const allMessages = mergeChatMessages(pendingOptimistic, serverMessages);

  // "Helpful?" only after real help (code, a plan, a proper explanation) — never small talk — under the
  // LAST message of that answer, at most once a day per chat, and gone once they reply.
  const latestAnswer: ChatMessageItem[] = [];
  for (const m of allMessages) {
    if (m.role !== 'assistant' || m.id.startsWith('crisis-')) break;
    latestAnswer.push(m);
  }
  const latestAnswerId = latestAnswer[0]?.id;
  useEffect(() => {
    if (!isExpert || isTyping || !effectiveConvId || !latestAnswerId || helpfulId === latestAnswerId) return;
    if (!looksLikeRealHelp(latestAnswer.map((m) => m.content).reverse())) return;
    const key = `lovira:helpful-asked:${effectiveConvId}`;
    let cancelled = false;
    (async () => {
      let last: number | null = null;
      try {
        last = Number(await AsyncStorage.getItem(key)) || null;
      } catch {
        /* storage unavailable: still ask */
      }
      if (cancelled || !mayAskHelpful(last)) return;
      setHelpfulId(latestAnswerId);
      AsyncStorage.setItem(key, String(Date.now())).catch(() => undefined);
    })();
    return () => {
      cancelled = true;
    };
  }, [isExpert, isTyping, effectiveConvId, latestAnswerId]);

  // Streams of replies still being written (see sendTurn). Closed when the user leaves the chat or
  // the app, so the server sends the reply as a notification; reopened view just refetches.
  const openTurnsRef = useRef(new Set<{ abort: AbortController; saved: boolean; leaving: boolean }>());
  // Asking for notifications: when they leave a chat that went well (her messages arrived, no crisis),
  // never in the middle of a conversation.
  const visitStartRef = useRef(Date.now());
  const crisisThisVisitRef = useRef(false);
  const messagesRef = useRef<typeof allMessages>([]);
  messagesRef.current = allMessages;
  const repliesThisVisit = () =>
    messagesRef.current.filter(m => m.role === 'assistant' && new Date(m.createdAt).getTime() >= visitStartRef.current - 5_000).length;
  const whoRef = useRef({ name: '', avatarUrl: undefined as string | null | undefined });
  whoRef.current = { name: characterName, avatarUrl: characterAvatarUrl };
  useEffect(() => {
    const leave = () =>
      openTurnsRef.current.forEach(t => {
        if (t.saved) t.abort.abort();
        else t.leaving = true;
      });
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        if (effectiveConvId) queryClient.invalidateQueries({ queryKey: ['messages', effectiveConvId] });
      } else leave();
    });
    return () => {
      sub.remove();
      leave();
      // The Chats list should show this chat's latest message right away.
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    };
  }, [effectiveConvId, queryClient]);

  // Only when they really leave the chat (unmount) — not when a first message creates the conversation and its
  // id changes: that showed "Can she message you?" mid-chat, on top of an open sheet.
  useEffect(
    () => () => {
      // However they arrived (live stream, background turn, refetch): her messages during this visit.
      const replies = repliesThisVisit();
      if (!crisisThisVisitRef.current && replies > 0) PushPrimer.noteGoodMoment({ ...whoRef.current, replies });
    },
    [], // reads refs at unmount
  );

  // A push for this chat while it is on screen: show the new message instead of a notification.
  useEffect(
    () =>
      PushService.onChatPush(pushedCharacterId => {
        if (pushedCharacterId === characterId && effectiveConvId) {
          queryClient.invalidateQueries({ queryKey: ['messages', effectiveConvId] });
        }
      }),
    [characterId, effectiveConvId, queryClient],
  );

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = e.nativeEvent.contentOffset.y;
    setIsScrolledUp(offsetY > 100);
  };

  const scrollToBottom = useCallback(() => {
    if (!isScrolledUp && flatListRef.current) {
      flatListRef.current.scrollToOffset({ offset: 0, animated: true });
    }
  }, [isScrolledUp]);

  useEffect(() => {
    if (isTyping) {
      scrollToBottom();
    }
  }, [isTyping, serverMessages.length, scrollToBottom]);

  // Watchdog: if a turn's connection silently dies, stop showing "typing" after a while and show
  // whatever the server has stored (the reply is saved server-side even if the stream was lost).
  useEffect(() => {
    if (!isTyping) return;
    const t = setTimeout(() => {
      setIsTyping(false);
      queryClient.invalidateQueries({ queryKey: ['messages', effectiveConvId] });
    }, 90_000);
    return () => clearTimeout(t);
    // eslint-disable-next-line
  }, [isTyping, effectiveConvId]);

  /** Puts a stored message into the chat immediately (newest first, ordered by sequence). */
  const upsertServerMessage = useCallback(
    (msg: ChatMessageItem) => {
      queryClient.setQueryData(['messages', effectiveConvId], (old: any) => {
        if (!old?.pages?.length) return old;
        const [first, ...rest] = old.pages;
        const items = [msg, ...first.items.filter((m: ChatMessageItem) => m.id !== msg.id)].sort(
          (a: ChatMessageItem, b: ChatMessageItem) => (b.sequenceNumber ?? 0) - (a.sequenceNumber ?? 0),
        );
        return { ...old, pages: [{ ...first, items }, ...rest] };
      });
    },
    [queryClient, effectiveConvId],
  );

  /**
   * A message was stored while another turn is answering (e.g. her reply is still coming on another
   * request, or she's replying in the background): keep the typing indicator and pick up her
   * messages from the server as they are stored.
   */
  const followBackgroundTurn = () => {
    if (activeTurnsRef.current > 0) return; // this screen's open turn will deliver them
    setIsTyping(true);
    if (typingPollRef.current) clearInterval(typingPollRef.current);
    const startedAt = Date.now();
    const lastSeq = serverMessages[0]?.sequenceNumber ?? 0;
    typingPollRef.current = setInterval(async () => {
      const result = await refetchMessages();
      const newest = result.data?.pages?.[0]?.items?.[0];
      const answered = newest && newest.role === 'assistant' && (newest.sequenceNumber ?? 0) > lastSeq;
      if (answered || Date.now() - startedAt > 60_000) {
        if (typingPollRef.current) clearInterval(typingPollRef.current);
        typingPollRef.current = null;
        if (activeTurnsRef.current === 0) setIsTyping(false);
      }
    }, 2000);
  };

  /** Opens one server turn: stores the message (unless retrying) and receives her reply bubbles. */
  const runTurn = async (opts: {
    content: string;
    clientRequestId: string;
    retryMessageId?: string;
    restoreOnReject: boolean;
    replyTo?: { id: string; role: 'user' | 'assistant'; snippet: string };
  }) => {
    if (!effectiveConvId) return;
    let saved = Boolean(opts.retryMessageId);
    // Set when the server answered a blocked crisis message with caring words instead of an error.
    let supported = false;
    activeTurnsRef.current += 1;
    // Leaving the chat closes this stream so the server knows to notify instead (the reply is
    // still written and saved). Never before the message itself is saved, or it could be lost.
    const turn = { abort: new AbortController(), saved: false, leaving: false };
    openTurnsRef.current.add(turn);
    try {
      await ChatStreamClient.streamMessage(
        effectiveConvId,
        opts.content,
        opts.clientRequestId,
        {
          onSaved: payload => {
            saved = true;
            turn.saved = true;
            // The server's copy replaces the instant one. Drop the instant copy now — if it were only hidden
            // by matching, it would come back at the bottom once its server copy left the loaded page.
            setOptimisticMessages(prev => prev.filter(m => m.clientRequestId !== opts.clientRequestId));
            if (turn.leaving) setTimeout(() => turn.abort.abort(), 0);
            upsertServerMessage({
              id: payload.messageId,
              conversationId: effectiveConvId,
              senderType: 'USER',
              role: 'user',
              content: opts.content,
              status: 'SENT',
              clientRequestId: payload.clientRequestId ?? opts.clientRequestId,
              replyToMessageId: opts.replyTo?.id ?? null,
              replyTo: opts.replyTo ? { ...opts.replyTo, available: true } : null,
              sequenceNumber: payload.sequenceNumber,
              retryCount: 0,
              parts: [],
              createdAt: payload.createdAt,
              updatedAt: payload.createdAt,
            } as ChatMessageItem);
          },
          onQueued: () => followBackgroundTurn(),
          onTyping: () => setIsTyping(true),
          onBubble: payload => {
            setReplyNotice(null);
            setIsTyping(false);
            upsertServerMessage({
              id: payload.messageId,
              conversationId: effectiveConvId,
              senderType: 'CHARACTER',
              role: 'assistant',
              content: payload.content,
              status: 'SENT',
              sequenceNumber: payload.sequenceNumber,
              retryCount: 0,
              parts: [],
              createdAt: payload.createdAt,
              updatedAt: payload.createdAt,
            } as ChatMessageItem);
            scrollToBottom();
          },
          onReplyDelayed: payload => setReplyNotice({ kind: 'delayed', text: payload.message }),
          onReplyFailed: payload => {
            setIsTyping(false);
            setReplyNotice({ kind: 'failed', text: payload.message });
          },
          onTurnCompleted: () => {
            setReplyNotice(n => (n?.kind === 'delayed' ? null : n));
            refetchRelationship();
            queryClient.invalidateQueries({ queryKey: ['conversations'] });
          },
          onCrisisSupport: payload => {
            supported = true;
            crisisThisVisitRef.current = true;
            setIsTyping(false);
            setSendError(null);
            // Shown on this phone only (the blocked text never reaches the server): her caring words and
            // the helplines, right after their message — never an error in that moment.
            const at = Date.now();
            const care = payload.messages.map(
              (text, i) =>
                ({
                  id: `crisis-${opts.clientRequestId}-${i}`,
                  conversationId: effectiveConvId,
                  senderType: 'CHARACTER',
                  role: 'assistant',
                  content: text,
                  status: 'SENT',
                  sequenceNumber: Number.MAX_SAFE_INTEGER,
                  retryCount: 0,
                  parts: [],
                  createdAt: new Date(at + i).toISOString(),
                  updatedAt: new Date(at + i).toISOString(),
                }) as ChatMessageItem,
            );
            setOptimisticMessages(prev => [...care.reverse(), ...prev]);
            scrollToBottom();
          },
          onFailed: payload => {
            setIsTyping(false);
            if (supported) return;
            if (!saved) {
              // Refused before it was stored (blocked, rate-limited, offline): never lose the text.
              setOptimisticMessages(prev => prev.filter(m => m.clientRequestId !== opts.clientRequestId));
              if (opts.restoreOnReject) setInputText(prev => (prev.trim() ? prev : opts.content));
              if (payload.errorCode !== 'LIMIT_REACHED') {
                setSendError(payload.errorMessage);
              }
            } else {
              setReplyNotice({ kind: 'failed', text: `Couldn't reach ${characterName}. Tap to try again.` });
            }
          },
        },
        turn.abort.signal,
        opts.retryMessageId,
        opts.replyTo?.id,
      );
    } catch (err: any) {
      if (!saved) {
        setOptimisticMessages(prev => prev.filter(m => m.clientRequestId !== opts.clientRequestId));
        if (opts.restoreOnReject) setInputText(prev => (prev.trim() ? prev : opts.content));
        setSendError(err?.message || 'Message could not be sent. Please try again.');
      }
    } finally {
      openTurnsRef.current.delete(turn);
      activeTurnsRef.current = Math.max(0, activeTurnsRef.current - 1);
      if (activeTurnsRef.current === 0 && !typingPollRef.current) setIsTyping(false);
      queryClient.invalidateQueries({ queryKey: ['messages', effectiveConvId] });
    }
  };

  // 6. Send Message Handler
  // `requestId`: a gift paid on the server is sent with the same id, so the server knows it was paid for.
  const handleSendMessage = async (textToSend?: string, requestId?: string) => {
    const content = (textToSend || inputText).trim();
    if (!content || !effectiveConvId) return;

    // Pre-check message quota: if user is paywalled, open Paywall directly
    // without creating a temporary ghost bubble or clearing their input text.
    if (!requestId && !canSendMessage()) {
      refetchAllowance();
      refetchBilling();
      navigation.navigate('Paywall', {
        reason: isPremiumUser ? 'fair_use' : 'free_limit',
        resetsAt: allowance?.resetsAt,
      });
      return;
    }

    if (!textToSend) setInputText('');
    setSendError(null);
    const replying = replyTarget ?? undefined;
    setReplyTarget(null);

    const clientRequestId = requestId ?? `req-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const now = new Date().toISOString();
    setOptimisticMessages(prev => [
      {
        id: `temp-user-${clientRequestId}`,
        conversationId: effectiveConvId,
        senderType: 'USER',
        role: 'user',
        content,
        status: 'SENT',
        sequenceNumber: Number.MAX_SAFE_INTEGER,
        retryCount: 0,
        parts: [],
        clientRequestId,
        replyToMessageId: replying?.id ?? null,
        replyTo: replying ? { ...replying, available: true } : null,
        createdAt: now,
        updatedAt: now,
      } as ChatMessageItem,
      ...prev,
    ]);
    scrollToBottom();
    await runTurn({ content, clientRequestId, restoreOnReject: !textToSend, replyTo: replying });
  };

  /** Ask her to answer whatever is still unanswered (after a failure). */
  const retryPendingReply = () => {
    const lastUser = serverMessages.find(m => m.role === 'user');
    if (!lastUser) return;
    setReplyNotice(null);
    setIsTyping(true);
    runTurn({
      content: lastUser.content,
      clientRequestId: `retry-${Date.now()}`,
      retryMessageId: lastUser.id,
      restoreOnReject: false,
    });
  };

  const handleRetry = (content: string, message?: ChatMessageItem) => {
    if (message && message.role === 'assistant') {
      retryPendingReply();
      return;
    }
    handleSendMessage(content);
  };

  const [feedbackTarget, setFeedbackTarget] = useState<{ messageId: string; score: 1 | -1 } | null>(
    null,
  );
  const handleFeedback = async (messageId: string, rating: 'positive' | 'negative') => {
    if (!activeConversationId) return;
    if (rating === 'negative') {
      setFeedbackTarget({ messageId, score: -1 });
      return;
    }
    try {
      await feedbackApi.submitMessageFeedback(activeConversationId, messageId, {
        rating: 'THUMBS_UP',
      });
      ToastService.show({
        message: 'Thank you for your feedback!',
        type: 'success',
        duration: 2000,
      });
    } catch {
      ToastService.show({
        message: 'Could not send feedback. Please try again.',
        type: 'error',
        duration: 2500,
      });
    }
  };

  // Gifts cost coins: paid on the server first (once per request id), then sent as a message with that id.
  const sendingGiftRef = useRef(false);
  const handleSendGift = async (gift: GiftItem) => {
    if (!effectiveConvId) return;
    // One gift at a time: extra taps while the first is being paid for would each buy another gift (seen: three
    // chocolates in 100 ms). They're ignored until it's done.
    if (sendingGiftRef.current) return;
    if (giftCatalog?.charged && giftCatalog.coins < gift.coins) {
      setIsGiftModalVisible(false);
      setCoinStore({ visible: true, reason: `${gift.icon} ${gift.name} needs ${gift.coins} coins.` });
      return;
    }
    const clientRequestId = `req-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    sendingGiftRef.current = true;
    try {
      const paid = await GiftsApi.send(effectiveConvId, gift.id, clientRequestId);
      setIsGiftModalVisible(false);
      tapFeedback('medium');
      // After the sheet has slid away: Android draws a Modal above everything, so a burst started now is hidden.
      setTimeout(() => setGiftBurst((b) => ({ emoji: gift.icon, key: b.key + 1 })), 380);
      void handleSendMessage(paid.text, clientRequestId);
      ToastService.show({ message: `${gift.icon} ${gift.name} sent to ${companionFirstName}`, type: 'success', duration: 2500 });
      refetchBilling();
      refetchGifts();
      refetchRelationship();
    } catch (err) {
      if ((err as { code?: string })?.code === 'CREDIT_BALANCE_INSUFFICIENT') {
        setIsGiftModalVisible(false);
        setCoinStore({ visible: true, reason: `${gift.icon} ${gift.name} needs ${gift.coins} coins.` });
      } else {
        ToastService.show({ message: (err as { message?: string })?.message || 'Could not send the gift. Please try again.', type: 'error', duration: 3000 });
      }
    } finally {
      sendingGiftRef.current = false;
    }
  };

  const executeClearChat = async () => {
    if (!effectiveConvId) return;
    try {
      await ConversationApi.clearChat(effectiveConvId, false);
      setOptimisticMessages([]);
      await queryClient.resetQueries({ queryKey: ['messages', effectiveConvId] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      ToastService.show({ message: 'Chat cleared.', type: 'info', duration: 2000 });
    } catch {
      ToastService.show({ message: 'Could not clear the chat. Try again.', type: 'error', duration: 2500 });
    }
  };

  const executeStartFresh = async () => {
    if (!effectiveConvId) return;
    try {
      await ConversationApi.startFresh(effectiveConvId);
      queryClient.removeQueries({ queryKey: ['messages', effectiveConvId] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      ToastService.show({ message: `${characterName} has forgotten everything.`, type: 'info', duration: 2500 });
      navigation.goBack();
    } catch {
      ToastService.show({ message: 'Could not start fresh. Try again.', type: 'error', duration: 2500 });
    }
  };

  const handleClearChat = () => {
    setIsMenuVisible(false);
    if (!effectiveConvId) return;
    setChatConfirmModal('clear');
  };

  const handleStartFresh = () => {
    setIsMenuVisible(false);
    if (!effectiveConvId) return;
    setChatConfirmModal('start_fresh');
  };

  const handleReportCharacter = async () => {
    setIsReportModalVisible(false);
    try {
      await ModerationApi.submitReport({
        characterId,
        reasonCode: reportReason,
        details:
          reportNotes.trim().length >= 10
            ? reportNotes.trim()
            : `User reported character for ${reportReason} from chat screen`,
      });
      ToastService.show({
        message: 'Report submitted. Our safety team will review it.',
        type: 'success',
        duration: 3000,
      });
    } catch {
      ToastService.show({ message: 'Could not submit report.', type: 'error', duration: 2500 });
    }
  };

  const TYPING_ITEM_ID = 'typing-indicator';

  // Swipe / long-press "Reply" on a message.
  const handleReply = (m: ChatMessageItem) => {
    setReplyTarget({
      id: m.id,
      role: m.role === 'user' ? 'user' : 'assistant',
      snippet: m.content.startsWith('```') ? '💻 Code' : m.content.replace(/\s+/g, ' ').slice(0, 140),
    });
  };

  // Tap a quote: scroll to the original and highlight it for a moment.
  const jumpTo = (messageId: string) => {
    const index = listData.findIndex((x) => x.id === messageId);
    if (index < 0) {
      ToastService.show({ message: 'That message is further up — scroll up to load it.', type: 'info', duration: 2000 });
      return;
    }
    flatListRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
    setHighlightId(messageId);
    setTimeout(() => setHighlightId((h) => (h === messageId ? null : h)), 1600);
  };

  // Stable handlers for the (memoized) bubbles: always call the latest version of each handler.
  const handlersRef = useRef({ handleRetry, handleFeedback, handleReply, jumpTo });
  handlersRef.current = { handleRetry, handleFeedback, handleReply, jumpTo };
  const onRetryStable = useCallback((c: string, m?: ChatMessageItem) => handlersRef.current.handleRetry(c, m), []);
  const onFeedbackStable = useCallback((id: string, r: 'positive' | 'negative') => handlersRef.current.handleFeedback(id, r), []);
  const onReplyStable = useCallback((m: ChatMessageItem) => handlersRef.current.handleReply(m), []);
  const onQuoteStable = useCallback((id: string) => handlersRef.current.jumpTo(id), []);

  // Runs of messages from the same person within 5 minutes form a group (the list is newest-first).
  const sameGroup = (a: ChatMessageItem | DateDivider | undefined, b: ChatMessageItem | DateDivider) =>
    Boolean(a) &&
    !isDateDivider(a!) &&
    !isDateDivider(b) &&
    (a as ChatMessageItem).role === (b as ChatMessageItem).role &&
    Math.abs(new Date((a as ChatMessageItem).createdAt).getTime() - new Date((b as ChatMessageItem).createdAt).getTime()) < 5 * 60_000;

  const renderMessageItem = ({ item, index }: { item: ChatMessageItem | DateDivider; index: number }) => {
    if (isDateDivider(item)) {
      return (
        <View style={styles.todayPillContainer}>
          <View style={styles.todayPill}>
            <Text style={styles.todayPillText}>{item.label}</Text>
          </View>
        </View>
      );
    }
    const isLatestAnswer = !isTyping && item.id === helpfulId && item.id === latestAnswerId && allMessages[0]?.id === item.id;
    const rate = (rating: 'positive' | 'negative') => {
      setRatedIds((prev) => new Set(prev).add(item.id));
      handleFeedback(item.id, rating);
    };
    return (
      <>
        <MessageBubble
          message={item}
          characterAvatarUrl={characterAvatarUrl}
          characterName={characterName}
          isStreaming={item.id === TYPING_ITEM_ID}
          onRetry={onRetryStable}
          onFeedback={onFeedbackStable}
          onReply={onReplyStable}
          onQuotePress={onQuoteStable}
          highlighted={highlightId === item.id}
          group={{ first: !sameGroup(listData[index + 1], item), last: !sameGroup(listData[index - 1], item) }}
        />
        {isLatestAnswer && (
          <View style={styles.helpfulRow}>
            {ratedIds.has(item.id) ? (
              <Text style={styles.helpfulText}>Thanks for telling us 🙏</Text>
            ) : (
              <>
                <Text style={styles.helpfulText}>Helpful?</Text>
                <TouchableOpacity onPress={() => rate('positive')} accessibilityRole="button" accessibilityLabel="This answer helped">
                  <Text style={styles.helpfulBtn}>👍</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => rate('negative')} accessibilityRole="button" accessibilityLabel="This answer did not help">
                  <Text style={styles.helpfulBtn}>👎</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}
      </>
    );
  };

  // While she is typing, a "…" bubble sits under her latest message (inverted list: index 0).
  // Recomputed only when messages change (not on every keystroke).
  const today = new Date().toDateString();
  const withDividers = useMemo(() => withDateDividers(allMessages, new Date()), [messagesData, optimisticMessages, today]);
  const listData: Array<ChatMessageItem | DateDivider> = isTyping || liveTyping
    ? [
        {
          id: TYPING_ITEM_ID,
          conversationId: effectiveConvId ?? '',
          senderType: 'CHARACTER',
          role: 'assistant',
          content: '',
          status: 'STREAMING',
          sequenceNumber: Number.MAX_SAFE_INTEGER,
          retryCount: 0,
          parts: [],
          createdAt: TYPING_AT,
          updatedAt: TYPING_AT,
        } as ChatMessageItem,
        ...withDividers,
      ]
    : withDividers;

  // Distinct screen states: never show the "new chat" screen while history is still loading or
  // failed to load (that looked like the conversation had vanished).
  const hasHistoryLoaded = Boolean(messagesData);
  const isHistoryLoading = isConvLoading || (Boolean(effectiveConvId) && isMessagesPending && !hasHistoryLoaded);
  const isHistoryError = (isConvError && !conversation) || (Boolean(effectiveConvId) && isMessagesError && !hasHistoryLoaded);

  const renderEmptyState = () => {
    if (isHistoryLoading || allMessages.length > 0) return null;

    // Their own first lines (from the admin console) when they have them; a neutral set otherwise.
    const own = ((characterProfile as { conversationStarters?: string[] } | undefined)?.conversationStarters ?? []).filter(Boolean);
    const starters = own.length ? own.slice(0, 3) : ['Hii! Kaise ho?', 'Apne baare mein kuch batao', 'Aaj ka din thoda lamba tha'];

    return (
      <View style={styles.emptyContainer}>
        <Avatar
          uri={characterAvatarUrl}
          name={characterName}
          size="xl"
          style={styles.emptyAvatar}
        />
        <Text style={styles.emptyTitle}>{characterName}</Text>
        <Text style={styles.emptyBio}>{characterTagline}</Text>

        <View style={styles.startersContainer}>
          <SectionLabel>Start with</SectionLabel>
          {starters.map((starter, i) => (
            <TouchableOpacity
              key={i}
              style={styles.starterPill}
              onPress={() => handleSendMessage(starter)}
              activeOpacity={0.8}
            >
              <Text style={styles.starterText}>{starter}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  };

  const relationshipStage = relationshipData?.stage || 'STRANGER';
  const stageInfo = getStageDetails(relationshipStage);
  const intimacyPercent = relationshipData
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            (relationshipData.familiarity +
              relationshipData.trust +
              relationshipData.comfort +
              relationshipData.affection +
              relationshipData.engagement) /
              5,
          ),
        ),
      )
    : 20;

  return (
    <View style={styles.screenWrapper}>
      <StatusBar barStyle="light-content" />

      <View
        style={[
          styles.container,
          {
            paddingBottom:
              Platform.OS === 'ios'
                ? keyboardHeight > 0
                  ? keyboardHeight
                  : 0
                : keyboardHeight > 0
                  ? keyboardHeight + insets.bottom + 6
                  : 0,
          },
        ]}
      >
        {/* Top App Bar with safe area paddingTop */}
        <View style={[styles.header, { paddingTop: insets.top > 0 ? insets.top + 4 : 12 }]}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={navigation.goBack}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            activeOpacity={0.7}
          >
            <Icon name="chevron-left" size={24} color={darkThemeColors.textPrimary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerTitleContainer}
            activeOpacity={0.85}
            onPress={() => {
              if (characterEffectiveId) {
                navigation.navigate('CharacterDetail', {
                  characterId: characterEffectiveId,
                  characterSlug: characterEffectiveSlug,
                });
              }
            }}
          >
            <View style={styles.avatarWrapper}>
              <Avatar uri={characterAvatarUrl} name={characterName} size="sm" />
              <View style={styles.onlineBadge} />
            </View>
            <View style={styles.headerTextCol}>
              <Text style={styles.headerName} numberOfLines={1}>
                {characterName}
              </Text>
              {isTyping || liveTyping ? (
                <Text style={styles.headerStatus}>typing…</Text>
              ) : (
                // Where the two of you are: the stage and how far along it you are.
                <View style={styles.levelRow} accessibilityLabel={`${stageInfo.label}, ${intimacyPercent}%`}>
                  <Text style={styles.levelText} numberOfLines={1}>{stageInfo.label}</Text>
                  <ProgressBar value={intimacyPercent / 100} height={4} style={styles.levelBar} />
                </View>
              )}
            </View>
          </TouchableOpacity>

          {/* Header Right Actions: Menu */}
          <View style={styles.headerRightActions}>
            <TouchableOpacity
              style={styles.headerIconButton}
              onPress={() => setIsMenuVisible(true)}
              activeOpacity={0.7}
              accessibilityLabel="More options"
            >
              <Icon name="more-vertical" size={19} color={darkThemeColors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>

        <ChatBackdrop />

        {/* Message Stream */}
        {isHistoryLoading ? (
          <View style={styles.loadingContainer}>
            <Skeleton.Card height={90} />
            <Skeleton.Card height={70} />
            <Skeleton.Card height={100} />
          </View>
        ) : isHistoryError ? (
          <View style={styles.historyErrorContainer}>
            <Text style={styles.historyErrorTitle}>Couldn't load this chat</Text>
            <Text style={styles.historyErrorText}>Check your connection and try again.</Text>
            <TouchableOpacity
              style={styles.historyErrorButton}
              onPress={() => {
                if (!conversation) refetchConversation();
                else refetchMessages();
              }}
              accessibilityRole="button"
            >
              <Text style={styles.historyErrorButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : allMessages.length === 0 ? (
          // Rendered outside the inverted list: an inverted FlatList flips its empty component,
          // which is why the welcome text appeared mirrored.
          <ScrollView contentContainerStyle={styles.emptyScrollContent} keyboardShouldPersistTaps="handled">
            {renderEmptyState()}
          </ScrollView>
        ) : (
          <View style={styles.messageArea}>
            <FlatList
              ref={flatListRef}
              onScrollToIndexFailed={(info) =>
                flatListRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true })
              }
              data={listData}
              keyExtractor={item => item.id}
              renderItem={renderMessageItem}
              inverted
              // Smooth scrolling in long chats: render a little ahead, recycle what's far off screen.
              initialNumToRender={14}
              maxToRenderPerBatch={10}
              windowSize={11}
              removeClippedSubviews={Platform.OS === 'android'}
              onScroll={handleScroll}
              scrollEventThrottle={16}
              contentContainerStyle={styles.listContent}
              onEndReached={() => {
                if (hasNextPage && !isFetchingNextPage) {
                  fetchNextPage();
                }
              }}
              onEndReachedThreshold={0.3}
              ListFooterComponent={
                <>
                  {isFetchingNextPage ? (
                    <ActivityIndicator size="small" color={darkThemeColors.textPrimary} style={{ marginVertical: 12 }} />
                  ) : null}
                </>
              }
            />
          </View>
        )}


        {/* Floating Scroll to Bottom Button */}
        {isScrolledUp && (
          <TouchableOpacity
            style={styles.scrollToBottomBtn}
            onPress={() => flatListRef.current?.scrollToOffset({ offset: 0, animated: true })}
            activeOpacity={0.8}
          >
            <Icon name="chevron-down-double" size={16} color={darkThemeColors.textPrimary} />
          </TouchableOpacity>
        )}

        {/* A message that could not be stored (blocked / offline): the text is back in the box. */}
        {sendError && (
          <Banner type="error" message={sendError} onDismiss={() => setSendError(null)} />
        )}

        {/* Her reply is delayed or failed: a small note, never a fake message in the chat. */}
        {replyNotice && (
          <TouchableOpacity
            style={styles.replyNotice}
            activeOpacity={replyNotice.kind === 'failed' ? 0.7 : 1}
            disabled={replyNotice.kind !== 'failed'}
            onPress={retryPendingReply}
            accessibilityRole={replyNotice.kind === 'failed' ? 'button' : 'text'}
          >
            {replyNotice.kind === 'delayed' ? <ActivityIndicator size="small" color={darkThemeColors.textPrimary} /> : null}
            <Text style={styles.replyNoticeText}>{replyNotice.text}</Text>
          </TouchableOpacity>
        )}

        {/* Bottom Composer Footer */}
        <View
          style={[
            styles.composerContainer,
            {
              paddingBottom:
                keyboardHeight > 0
                  ? 8
                  : Math.max(insets.bottom, 12),
            },
          ]}
        >
          {replyTarget && (
            <View style={styles.replyBar}>
              <View style={styles.replyBarAccent} />
              <View style={styles.replyBarBody}>
                <Text style={styles.replyBarName}>{replyTarget.role === 'user' ? 'You' : characterName}</Text>
                <Text style={styles.replyBarText} numberOfLines={1}>
                  {replyTarget.snippet}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setReplyTarget(null)} accessibilityRole="button" accessibilityLabel="Cancel reply" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={styles.replyBarClose}>✕</Text>
              </TouchableOpacity>
            </View>
          )}
          <View style={styles.inputRow}>
            {/* Pill Container */}
            <View style={styles.pillInputContainer}>
              <TouchableOpacity
                style={styles.pillLeadingBtn}
                onPress={() => {
                  setInputText(prev => (prev ? `${prev} 😊` : '😊 '));
                }}
                activeOpacity={0.7}
                accessibilityLabel="Emoji"
              >
                <Text style={styles.pillEmojiIcon}>😊</Text>
              </TouchableOpacity>

              <TextInput
                style={styles.textInput}
                placeholder={`Message ${companionFirstName}...`}
                placeholderTextColor={darkThemeColors.textSecondary}
                value={inputText}
                onChangeText={setInputText}
                multiline
                maxLength={8000}
                selectionColor={darkThemeColors.textPrimary}
              />
            </View>

            {/* 🎁 when empty, send once they type (animated swap, haptic tap). */}
            <ComposerActionButton hasText={inputText.trim().length > 0} onSend={() => handleSendMessage()} onGift={() => setIsGiftModalVisible(true)} />
          </View>
        </View>

        <GiftBurst emoji={giftBurst.emoji} burstKey={giftBurst.key} />
        <CoinStoreSheet visible={coinStore.visible} reason={coinStore.reason} onClose={() => { setCoinStore({ visible: false }); void refetchGifts(); }} />

        {/* Virtual Gifts Modal */}
        <Modal
          visible={isGiftModalVisible}
          transparent
          animationType="slide"
          onRequestClose={() => setIsGiftModalVisible(false)}
        >
          <TouchableOpacity
            style={styles.modalOverlay}
            activeOpacity={1}
            onPress={() => setIsGiftModalVisible(false)}
          >
            <TouchableOpacity activeOpacity={1} onPress={() => undefined} style={styles.giftSheetContent}>
              <View style={styles.sheetHandle} />
              <View style={styles.giftHeader}>
                <View style={styles.giftAvatarRing}>
                  <Avatar uri={characterAvatarUrl} name={characterName} size="md" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.giftSheetTitle}>Make {companionFirstName} smile</Text>
                  <Text style={styles.giftSheetHint}>Send a little something</Text>
                </View>
                {giftCatalog?.charged === false ? null : (
                  <TouchableOpacity
                    onPress={() => {
                      setIsGiftModalVisible(false);
                      setCoinStore({ visible: true });
                    }}
                    style={styles.walletPill}
                    accessibilityRole="button"
                    accessibilityLabel={`You have ${walletCoins} coins. Get more coins`}
                  >
                    <Text style={styles.walletText}>🪙 {walletCoins.toLocaleString('en-IN')}</Text>
                    <Text style={styles.walletPlus}>+</Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.giftGrid}>
                {giftsToShow.map((gift, i) => {
                  const short = giftCatalog?.charged !== false && walletCoins < gift.coins;
                  const top = i === giftsToShow.length - 1;
                  return (
                    <TouchableOpacity
                      key={gift.id}
                      style={[styles.giftItem, top && styles.giftItemTop]}
                      onPress={() => void handleSendGift(gift)}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`${gift.name}, ${gift.coins} coins${short ? ', not enough coins' : ''}`}
                    >
                      {top && (
                        <View style={styles.topGiftRibbon}>
                          <Text style={styles.topGiftRibbonText}>SPECIAL</Text>
                        </View>
                      )}
                      <View style={[styles.giftIconHalo, top && styles.giftIconHaloTop]}>
                        <Text style={styles.giftIcon}>{gift.icon}</Text>
                      </View>
                      <Text style={styles.giftName} numberOfLines={1}>{gift.name.replace('Box of Belgian ', '')}</Text>
                      {giftCatalog?.charged === false ? (
                        <Text style={styles.giftFree}>Free</Text>
                      ) : (
                        <View style={[styles.coinBadge, top && styles.coinBadgeTop]}>
                          <Text style={[styles.coinText, top && styles.coinTextTop]}>🪙 {gift.coins}</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.giftSheetFooter}>
                <Text style={styles.giftSheetFooterText}>Gifts bring you closer</Text>
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* Options Menu Modal */}
        <Modal
          visible={isMenuVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setIsMenuVisible(false)}
        >
          <TouchableOpacity
            style={styles.modalOverlay}
            activeOpacity={1}
            onPress={() => setIsMenuVisible(false)}
          >
            <TouchableOpacity activeOpacity={1} onPress={() => undefined} style={[styles.menuSheetContent, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
              <View style={styles.sheetGrab} />
              <View style={styles.menuHead}>
                <Avatar uri={characterAvatarUrl} name={characterName} size="md" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuTitle} numberOfLines={1}>{characterName}</Text>
                  <Text style={styles.menuSub} numberOfLines={1}>{stageInfo.label} · {intimacyPercent}%</Text>
                </View>
              </View>
              <ListGroup>
                <ListRow
                  icon="user"
                  title="View profile"
                  onPress={() => {
                    setIsMenuVisible(false);
                    if (characterEffectiveId) {
                      navigation.navigate('CharacterDetail', {
                        characterId: characterEffectiveId,
                        characterSlug: characterEffectiveSlug,
                      });
                    }
                  }}
                />
                <ListRow icon="chat" title="Clear chat" subtitle="Messages go, memories stay" accessory="none" onPress={handleClearChat} />
                <ListRow icon="trash" title={`Start fresh with ${companionFirstName}`} subtitle="They forget everything" accessory="none" destructive onPress={handleStartFresh} />
              </ListGroup>
              <ListGroup style={styles.menuGroupGap}>
                <ListRow
                  icon="flag"
                  title="Report a reply"
                  accessory="none"
                  onPress={() => {
                    setIsMenuVisible(false);
                    setTimeout(() => setIsReportModalVisible(true), 150);
                  }}
                />
              </ListGroup>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* Simple Clean Dark Confirmation Dialog for ChatScreen */}
        <Modal
          visible={!!chatConfirmModal}
          transparent
          animationType="fade"
          onRequestClose={() => setChatConfirmModal(null)}
        >
          <TouchableWithoutFeedback onPress={() => setChatConfirmModal(null)}>
            <View style={styles.simpleBackdrop}>
              <TouchableWithoutFeedback>
                <View style={styles.simpleCard}>
                  <Text style={styles.simpleTitle}>
                    {chatConfirmModal === 'start_fresh'
                      ? `Start fresh with ${characterName}?`
                      : 'Clear chat messages?'}
                  </Text>

                  <TouchableOpacity
                    style={styles.simpleRow}
                    activeOpacity={0.7}
                    onPress={() => {
                      const action = chatConfirmModal;
                      setChatConfirmModal(null);
                      if (action === 'start_fresh') {
                        executeStartFresh();
                      } else {
                        executeClearChat();
                      }
                    }}
                  >
                    <Text
                      style={[
                        styles.simpleRowText,
                        chatConfirmModal === 'start_fresh' ? { color: darkThemeColors.textPrimary } : { color: darkThemeColors.danger },
                      ]}
                    >
                      {chatConfirmModal === 'start_fresh' ? 'Start Fresh' : 'Clear Chat'}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.simpleDivider} />

                  <TouchableOpacity
                    style={styles.simpleRow}
                    activeOpacity={0.7}
                    onPress={() => setChatConfirmModal(null)}
                  >
                    <Text style={styles.simpleCancelText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </TouchableWithoutFeedback>
            </View>
          </TouchableWithoutFeedback>
        </Modal>

        {/* Bond & Chemistry Modal */}
        <Modal
          visible={isBondModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setIsBondModalVisible(false)}
        >
          <TouchableOpacity
            style={styles.modalOverlay}
            activeOpacity={1}
            onPress={() => setIsBondModalVisible(false)}
          >
            <TouchableOpacity
              activeOpacity={1}
              style={styles.bondSheetContent}
              onPress={e => e.stopPropagation()}
            >
              {/* Header */}
              <View style={styles.bondHeader}>
                <Avatar uri={characterAvatarUrl} name={characterName} size="md" />
                <View style={styles.bondHeaderTextCol}>
                  <Text style={styles.bondTitle}>{characterName}</Text>
                  <View style={styles.bondStageBadge}>
                    <Text style={styles.bondStageBadgeText}>
                      {stageInfo.icon} {stageInfo.level} · {stageInfo.label}
                    </Text>
                  </View>
                </View>
              </View>

              <Text style={styles.bondDescription}>{stageInfo.description}</Text>

              {/* Main Intimacy Meter */}
              <View style={styles.bondMeterCard}>
                <View style={styles.bondMeterHeader}>
                  <Text style={styles.bondMeterLabel}>Connection Level</Text>
                  <Text style={styles.bondMeterValue}>{intimacyPercent}%</Text>
                </View>
                <View style={styles.bondProgressBarBg}>
                  <View style={[styles.bondProgressBarFill, { width: `${intimacyPercent}%` }]} />
                </View>
              </View>

              {/* Dimensions Breakdown */}
              <View style={styles.bondDimensionsContainer}>
                <View style={styles.bondDimensionRow}>
                  <Text style={styles.bondDimensionName}>🧠 Familiarity</Text>
                  <View style={styles.bondMiniBarBg}>
                    <View
                      style={[
                        styles.bondMiniBarFill,
                        {
                          width: `${Math.min(100, Math.max(0, relationshipData?.familiarity || 0))}%`,
                          backgroundColor: darkThemeColors.surfaceHover,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.bondDimensionVal}>{relationshipData?.familiarity || 0}%</Text>
                </View>

                <View style={styles.bondDimensionRow}>
                  <Text style={styles.bondDimensionName}>🤝 Trust</Text>
                  <View style={styles.bondMiniBarBg}>
                    <View
                      style={[
                        styles.bondMiniBarFill,
                        {
                          width: `${Math.min(100, Math.max(0, relationshipData?.trust || 20))}%`,
                          backgroundColor: darkThemeColors.online,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.bondDimensionVal}>{relationshipData?.trust || 20}%</Text>
                </View>

                <View style={styles.bondDimensionRow}>
                  <Text style={styles.bondDimensionName}>🛋️ Comfort</Text>
                  <View style={styles.bondMiniBarBg}>
                    <View
                      style={[
                        styles.bondMiniBarFill,
                        {
                          width: `${Math.min(100, Math.max(0, relationshipData?.comfort || 20))}%`,
                          backgroundColor: darkThemeColors.surfaceHover,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.bondDimensionVal}>{relationshipData?.comfort || 20}%</Text>
                </View>

                <View style={styles.bondDimensionRow}>
                  <Text style={styles.bondDimensionName}>❤️ Affection</Text>
                  <View style={styles.bondMiniBarBg}>
                    <View
                      style={[
                        styles.bondMiniBarFill,
                        {
                          width: `${Math.min(100, Math.max(0, relationshipData?.affection || 10))}%`,
                          backgroundColor: darkThemeColors.surfaceHover,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.bondDimensionVal}>{relationshipData?.affection || 10}%</Text>
                </View>

                <View style={styles.bondDimensionRow}>
                  <Text style={styles.bondDimensionName}>⚡ Engagement</Text>
                  <View style={styles.bondMiniBarBg}>
                    <View
                      style={[
                        styles.bondMiniBarFill,
                        {
                          width: `${Math.min(100, Math.max(0, relationshipData?.engagement || 50))}%`,
                          backgroundColor: darkThemeColors.gold,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.bondDimensionVal}>{relationshipData?.engagement || 50}%</Text>
                </View>
              </View>

              {/* Tip box */}
              <View style={styles.bondTipBox}>
                <Text style={styles.bondTipText}>
                  💡 Chat daily and share stories to level up your bond and unlock deeper responses.
                </Text>
              </View>

              {/* Actions */}
              <View style={styles.bondActionsRow}>
                <TouchableOpacity
                  style={styles.bondResetBtn}
                  onPress={() => {
                    setIsBondModalVisible(false);
                    handleStartFresh();
                  }}
                >
                  <Text style={styles.bondResetBtnText}>Start fresh</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.bondCloseBtn}
                  onPress={() => setIsBondModalVisible(false)}
                >
                  <Text style={styles.bondCloseBtnText}>Done</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* Moderation Report Modal */}
        <Modal
          visible={isReportModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setIsReportModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.reportSheetContent}>
              <Text style={styles.reportTitle}>Report Inappropriate Content</Text>
              <Text style={styles.reportSubtitle}>
                Help us keep our community safe and compliant.
              </Text>

              <View style={styles.reportReasonList}>
                {REPORT_REASONS.map(reason => (
                  <TouchableOpacity
                    key={reason.key}
                    style={[
                      styles.reportReasonItem,
                      reportReason === reason.key && styles.reportReasonItemSelected,
                    ]}
                    onPress={() => setReportReason(reason.key)}
                  >
                    <Text
                      style={[
                        styles.reportReasonText,
                        reportReason === reason.key && styles.reportReasonTextSelected,
                      ]}
                    >
                      {reason.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TextInput
                style={styles.reportInput}
                placeholder="Optional details for moderation team..."
                placeholderTextColor={darkThemeColors.textMuted}
                value={reportNotes}
                onChangeText={setReportNotes}
                multiline
              />

              <View style={styles.reportActionRow}>
                <TouchableOpacity
                  style={styles.reportCancelBtn}
                  onPress={() => setIsReportModalVisible(false)}
                >
                  <Text style={styles.reportCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.reportSubmitBtn} onPress={handleReportCharacter}>
                  <Text style={styles.reportSubmitText}>Submit Report</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {feedbackTarget && activeConversationId && (
          <MessageFeedbackModal
            visible={Boolean(feedbackTarget)}
            conversationId={activeConversationId}
            messageId={feedbackTarget.messageId}
            initialScore={feedbackTarget.score}
            onClose={() => setFeedbackTarget(null)}
            onSuccess={() => {
              setFeedbackTarget(null);
              ToastService.show({
                message: 'Thank you for your detailed feedback!',
                type: 'success',
                duration: 2500,
              });
            }}
          />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  replyNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 8,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: darkThemeColors.accentMuted,
  },
  replyNoticeText: { color: darkThemeColors.textPrimary, fontSize: 13 },
  historyErrorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 8,
  },
  historyErrorTitle: { color: darkThemeColors.textPrimary, fontSize: 17, fontWeight: '700' },
  historyErrorText: { color: darkThemeColors.textSecondary, fontSize: 14, textAlign: 'center' },
  historyErrorButton: {
    marginTop: 12,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 24,
    backgroundColor: darkThemeColors.accent,
  },
  historyErrorButtonText: { color: darkThemeColors.accentText, fontSize: 15, fontWeight: '600' },
  emptyScrollContent: { flexGrow: 1, justifyContent: 'center', paddingVertical: 24 },
  backgroundImage: {
    flex: 1,
    backgroundColor: darkThemeColors.background,
  },
  backgroundScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: darkThemeColors.scrim,
  },
  screenWrapper: {
    flex: 1,
    backgroundColor: darkThemeColors.background,
  },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 10,
    backgroundColor: darkThemeColors.background,
    borderBottomWidth: 1,
    borderBottomColor: darkThemeColors.borderSubtle,
  },
  backButton: {
    padding: 8,
    marginRight: 4,
    borderRadius: 12,
  },
  headerTitleContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarWrapper: {
    position: 'relative',
  },
  headerTextCol: {
    flex: 1,
  },
  headerName: {
    fontSize: 17,
    fontWeight: '700',
    color: darkThemeColors.textPrimary,
    letterSpacing: -0.2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 1,
  },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  levelText: { fontSize: 11.5, color: darkThemeColors.textSecondary, fontWeight: '600' },
  levelBar: { width: 64 },
  headerStatus: {
    fontSize: 12,
    color: darkThemeColors.online,
    fontWeight: '500',
  },
  relationshipBadge: {
    backgroundColor: darkThemeColors.accentMuted,
    borderWidth: 1,
    borderColor: darkThemeColors.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  relationshipBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: darkThemeColors.textPrimary,
    letterSpacing: 0.2,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: darkThemeColors.surface,
    borderWidth: 1,
    borderColor: darkThemeColors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: darkThemeColors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: darkThemeColors.online,
    borderWidth: 2,
    borderColor: darkThemeColors.background,
  },
  messageArea: {
    flex: 1,
  },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginBottom: 6,
    paddingRight: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    overflow: 'hidden',
  },
  replyBarAccent: {
    width: 4,
    alignSelf: 'stretch',
    backgroundColor: darkThemeColors.accent,
  },
  replyBarBody: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  replyBarName: {
    fontSize: 12,
    fontWeight: '700',
    color: darkThemeColors.textPrimary,
  },
  replyBarText: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  replyBarClose: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.6)',
  },
  helpfulRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginLeft: 56,
    marginTop: -2,
    marginBottom: 8,
  },
  helpfulText: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  helpfulBtn: {
    fontSize: 16,
  },
  floatingDateContainer: {
    position: 'absolute',
    top: 8,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 5,
  },
  todayPillContainer: {
    alignItems: 'center',
    marginVertical: 14,
  },
  todayPill: {
    backgroundColor: darkThemeColors.surface,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  todayPillText: {
    fontSize: 11,
    color: darkThemeColors.textPrimary,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  loadingContainer: {
    flex: 1,
    padding: spacing.lg,
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    marginTop: spacing.xl,
    transform: [{ scaleY: -1 }],
  },
  emptyAvatar: {
    marginBottom: spacing.md,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: darkThemeColors.textPrimary,
    marginBottom: 4,
    letterSpacing: -0.2,
  },
  emptyBio: {
    fontSize: 13,
    color: darkThemeColors.textPrimary,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: spacing.lg,
    maxWidth: 290,
  },
  startersContainer: {
    width: '100%',
    alignItems: 'center',
  },
  startersHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: darkThemeColors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  starterPill: {
    backgroundColor: darkThemeColors.surface,
    borderColor: darkThemeColors.borderStrong,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 22,
    marginVertical: 4,
    width: '100%',
    maxWidth: 320,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  starterText: {
    fontSize: 13,
    color: darkThemeColors.textPrimary,
    textAlign: 'center',
    fontWeight: '500',
  },
  scrollToBottomBtn: {
    position: 'absolute',
    bottom: 80,
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: darkThemeColors.surfaceElevated,
    borderWidth: 1,
    borderColor: darkThemeColors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 10,
  },
  composerContainer: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: darkThemeColors.background,
    borderTopWidth: 1,
    borderTopColor: darkThemeColors.borderSubtle,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pillInputContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    backgroundColor: darkThemeColors.surface,
    borderColor: darkThemeColors.borderStrong,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 12,
  },
  pillLeadingBtn: {
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillEmojiIcon: {
    fontSize: 20,
  },
  textInput: {
    flex: 1,
    color: darkThemeColors.textPrimary,
    fontSize: 15,
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  pillTrailingBtn: {
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  circleActionButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: darkThemeColors.surfaceHover,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.5,
    shadowRadius: 6,
    elevation: 5,
  },
  giftCircleButton: {
    backgroundColor: darkThemeColors.surfaceHover,
    borderWidth: 1,
    borderColor: darkThemeColors.borderStrong,
    shadowColor: '#000000',
  },
  giftActionEmoji: {
    fontSize: 20,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: darkThemeColors.scrim,
    justifyContent: 'flex-end',
  },
  giftSheetContent: {
    backgroundColor: darkThemeColors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 30,
    overflow: 'hidden',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  giftGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 200 },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: darkThemeColors.borderStrong,
    alignSelf: 'center',
    marginBottom: 14,
  },
  giftHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  giftAvatarRing: { alignItems: 'center', justifyContent: 'center' },
  giftSheetTitle: { fontSize: 20, fontWeight: '800', color: darkThemeColors.textPrimary, letterSpacing: -0.2 },
  giftSheetHint: { fontSize: 13.5, color: darkThemeColors.textSecondary, marginTop: 2 },
  walletPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 6,
    height: 36,
    borderRadius: 999,
    backgroundColor: darkThemeColors.goldBg,
    borderWidth: 1.2,
    borderColor: darkThemeColors.goldBg,
  },
  walletText: { color: darkThemeColors.gold, fontSize: 14.5, fontWeight: '900' },
  walletPlus: {
    color: darkThemeColors.accentText,
    fontSize: 16,
    fontWeight: '900',
    backgroundColor: darkThemeColors.gold,
    width: 24,
    height: 24,
    borderRadius: 12,
    textAlign: 'center',
    lineHeight: 24,
    overflow: 'hidden',
  },
  giftGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  giftItem: {
    width: '31.8%',
    backgroundColor: darkThemeColors.surfaceElevated,
    borderRadius: 18,
    paddingTop: 14,
    paddingBottom: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  giftItemTop: {
    borderColor: darkThemeColors.borderStrong,
    borderWidth: 1,
    backgroundColor: darkThemeColors.surfaceHover,
  },
  topGiftRibbon: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: darkThemeColors.accentMuted,
    paddingVertical: 2,
    alignItems: 'center',
  },
  topGiftRibbonText: {
    color: darkThemeColors.textPrimary,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  giftIconHalo: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    marginBottom: 6,
    marginTop: 2,
  },
  giftIconHaloTop: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderColor: darkThemeColors.borderStrong,
  },
  giftIcon: { fontSize: 34 },
  giftName: { fontSize: 13, fontWeight: '800', color: darkThemeColors.textPrimary, marginBottom: 8, textAlign: 'center' },
  giftFree: { fontSize: 12, fontWeight: '900', color: darkThemeColors.success },
  coinBadge: {
    backgroundColor: darkThemeColors.goldBg,
    borderWidth: 1,
    borderColor: darkThemeColors.goldBg,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  coinBadgeTop: {
    backgroundColor: darkThemeColors.gold,
    borderColor: darkThemeColors.gold,
  },
  coinText: { fontSize: 12, fontWeight: '900', color: darkThemeColors.gold },
  coinTextTop: { fontSize: 12, fontWeight: '900', color: darkThemeColors.textDisabled },
  giftSheetFooter: {
    marginTop: 16,
    alignItems: 'center',
    paddingVertical: 4,
  },
  giftSheetFooterText: {
    color: darkThemeColors.textMuted,
    fontSize: 12.5,
    textAlign: 'center',
  },
  menuSheetContent: {
    backgroundColor: darkThemeColors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 10,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  sheetGrab: { width: 40, height: 4, borderRadius: 2, backgroundColor: darkThemeColors.borderStrong, alignSelf: 'center', marginBottom: 14 },
  menuHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14, paddingHorizontal: 4 },
  menuTitle: { fontSize: 17, fontWeight: '700', color: darkThemeColors.textPrimary },
  menuSub: { fontSize: 13, color: darkThemeColors.textSecondary, marginTop: 1 },
  menuGroupGap: { marginTop: 10 },
  menuItem: {
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
  },
  menuItemText: {
    fontSize: 15,
    fontWeight: '700',
    color: darkThemeColors.textPrimary,
  },
  reportSheetContent: {
    backgroundColor: darkThemeColors.surfaceElevated,
    borderRadius: 24,
    padding: 24,
    marginHorizontal: 20,
    marginBottom: 'auto',
    marginTop: 'auto',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  reportTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: darkThemeColors.textPrimary,
    marginBottom: 4,
  },
  reportSubtitle: {
    fontSize: 13,
    color: darkThemeColors.textPrimary,
    marginBottom: 18,
  },
  reportReasonList: {
    flexDirection: 'column',
    gap: 8,
    marginBottom: 16,
  },
  reportReasonItem: {
    padding: 13,
    borderRadius: 12,
    backgroundColor: darkThemeColors.surfaceElevated,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  reportReasonItemSelected: {
    borderColor: darkThemeColors.borderStrong,
    backgroundColor: darkThemeColors.accentMuted,
  },
  reportReasonText: {
    fontSize: 13,
    color: darkThemeColors.textPrimary,
  },
  reportReasonTextSelected: {
    color: darkThemeColors.textPrimary,
    fontWeight: '700',
  },
  reportInput: {
    backgroundColor: darkThemeColors.surface,
    borderRadius: 12,
    padding: 14,
    color: darkThemeColors.textPrimary,
    fontSize: 13,
    minHeight: 65,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  reportActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  reportCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  reportCancelText: {
    color: darkThemeColors.textPrimary,
    fontWeight: '600',
  },
  reportSubmitBtn: {
    backgroundColor: darkThemeColors.surfaceHover,
    paddingVertical: 11,
    paddingHorizontal: 20,
    borderRadius: 12,
  },
  reportSubmitText: {
    color: darkThemeColors.textPrimary,
    fontWeight: '700',
  },
  bondSheetContent: {
    backgroundColor: darkThemeColors.surfaceElevated,
    borderRadius: 24,
    padding: 22,
    marginHorizontal: 20,
    marginBottom: 'auto',
    marginTop: 'auto',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    maxWidth: 420,
    width: '90%',
    alignSelf: 'center',
  },
  bondHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 12,
  },
  bondHeaderTextCol: {
    flex: 1,
    gap: 4,
  },
  bondTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: darkThemeColors.textPrimary,
  },
  bondStageBadge: {
    alignSelf: 'flex-start',
    backgroundColor: darkThemeColors.accentMuted,
    borderWidth: 1,
    borderColor: darkThemeColors.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  bondStageBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: darkThemeColors.textPrimary,
  },
  bondDescription: {
    fontSize: 13,
    color: darkThemeColors.textPrimary,
    lineHeight: 18,
    marginBottom: 16,
  },
  bondMeterCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  bondMeterHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  bondMeterLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: darkThemeColors.textPrimary,
  },
  bondMeterValue: {
    fontSize: 14,
    fontWeight: '800',
    color: darkThemeColors.textPrimary,
  },
  bondProgressBarBg: {
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  bondProgressBarFill: {
    height: '100%',
    backgroundColor: darkThemeColors.surfaceHover,
    borderRadius: 4,
  },
  bondDimensionsContainer: {
    gap: 9,
    marginBottom: 14,
  },
  bondDimensionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bondDimensionName: {
    fontSize: 12,
    color: darkThemeColors.textPrimary,
    width: 105,
    fontWeight: '500',
  },
  bondMiniBarBg: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    overflow: 'hidden',
  },
  bondMiniBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  bondDimensionVal: {
    fontSize: 11,
    fontWeight: '600',
    color: darkThemeColors.textPrimary,
    width: 32,
    textAlign: 'right',
  },
  bondTipBox: {
    backgroundColor: darkThemeColors.accentMuted,
    borderRadius: 10,
    padding: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: darkThemeColors.borderStrong,
  },
  bondTipText: {
    fontSize: 11,
    color: darkThemeColors.textPrimary,
    lineHeight: 16,
  },
  bondActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bondResetBtn: {
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  bondResetBtnText: {
    fontSize: 12,
    color: darkThemeColors.danger,
    fontWeight: '600',
  },
  bondCloseBtn: {
    backgroundColor: darkThemeColors.surfaceHover,
    paddingVertical: 9,
    paddingHorizontal: 22,
    borderRadius: 20,
  },
  bondCloseBtnText: {
    color: darkThemeColors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  // Simple Dark Dialog Styles
  simpleBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  simpleCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: darkThemeColors.surfaceElevated,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: darkThemeColors.borderStrong,
    overflow: 'hidden',
  },
  simpleTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: darkThemeColors.textPrimary,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  simpleRow: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  simpleRowText: {
    fontSize: 15,
    fontWeight: '600',
    color: darkThemeColors.textPrimary,
  },
  simpleDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  simpleCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: darkThemeColors.textPrimary,
  },
});
