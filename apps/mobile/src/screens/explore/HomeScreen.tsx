import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  RefreshControl,
  StatusBar,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { DiscoveryApi } from '../../services/api/discoveryApi.js';
import type { RootStackParamList } from '../../navigation/types.js';
import {
  Skeleton,
  ErrorState,
  Button,
  Chip,
  ChipRow,
  CoinPill,
  OnlineDot,
  RoundButton,
} from '../../components/common/index.js';
import { chipLabelFor } from '../../utils/sectionSpy.js';
import type { CharacterCatalogItem, HomeFeedSection } from '@ai-companion/types';
import { PressableScale } from '../../components/common/PressableScale.js';
import { BottomFade } from '../../components/common/BottomFade.js';
import { CoinStoreSheet } from '../../components/billing/CoinStoreSheet.js';
import { useBillingStore } from '../../stores/billingStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { FadeIn } from '../../components/common/FadeIn.js';
import { AGE_BLUR_RADIUS, AgeRestrictedBadge, ageRestricted, openIfAllowed } from '../../components/common/AgeRestricted.js';
import { RecentChatsRow, greetingFor, useRecentChats } from '../../components/home/ContinueChatCard.js';
import { FallbackImage } from '../../components/common/FallbackImage.js';
import { thumb, prefetchImages } from '../../utils/thumb.js';
import { darkThemeColors as C, layout, radius, typography } from '../../theme/index.js';

const GRID_GAP = 10;

type NavigationProp = StackNavigationProp<RootStackParamList>;

/** Section titles without their emoji ("💕 Love & Romance" → "Love & Romance"). */
const cleanTitle = (raw: string) =>
  raw
    .replace(/\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Emoji_Modifier}|\p{Emoji_Component}|\p{Emoji}/gu, '')
    .replace(/[\u{FE00}-\u{FE0F}]/gu, '')
    .trim();

const dayOfYear = () => {
  const now = new Date();
  return Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86_400_000);
};

/**
 * Home: who you already talk to (a row of faces), one big pick for today, then one category at a time in a
 * two-column grid (the chips switch it). Same feed, same order rules as before.
 */
export const HomeScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const navigation = useNavigation<NavigationProp>();
  const coins = useBillingStore((st) => st.creditWallet?.availableBalance ?? 0);
  const loadBilling = useBillingStore((st) => st.loadBillingState);
  useEffect(() => {
    void loadBilling().catch(() => undefined);
  }, [loadBilling]);
  const [coinStoreOpen, setCoinStoreOpen] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const displayName = useAuthStore((s) => s.user?.profile?.displayName ?? null);
  const firstName = displayName?.trim().split(/\s+/)[0] || null;
  const recentChats = useRecentChats();

  const { data: homeFeed, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ['discovery', 'home'],
    queryFn: () => DiscoveryApi.getHomeFeed(false),
  });

  const contentWidth = Math.min(width, 720);
  const cardWidth = Math.floor((contentWidth - layout.gutter * 2 - GRID_GAP) / 2);
  const cardHeight = Math.round(cardWidth * 1.32);

  // Prime the image cache with the top character photos.
  useEffect(() => {
    if (homeFeed?.sections) {
      const urls: string[] = [];
      for (const section of homeFeed.sections) {
        for (const item of section.items ?? []) {
          const it = item as { coverImageUrl?: string; avatarUrl?: string };
          if (it.coverImageUrl) urls.push(it.coverImageUrl);
          if (it.avatarUrl) urls.push(it.avatarUrl);
        }
      }
      prefetchImages(urls.slice(0, 20), cardWidth);
    }
  }, [homeFeed, cardWidth]);

  const handleOpenCharacter = (char: CharacterCatalogItem) => {
    navigation.navigate('CharacterDetail', { characterId: char.id, characterSlug: char.slug });
  };

  const handleSayHi = (char: CharacterCatalogItem) => {
    const existing = recentChats.find((c) => c.character.id === char.id);
    navigation.navigate('Chat', {
      characterId: char.id,
      conversationId: existing?.id,
      characterName: char.name,
      characterAvatarUrl: char.avatarUrl ?? undefined,
      characterSlug: char.slug,
    });
  };

  const handleOpenCategory = (categorySlug: string, categoryName?: string) => {
    navigation.navigate('CategoryBrowser', { categorySlug, categoryName: categoryName || categorySlug });
  };

  // Every category, in order (the chips mirror these).
  const { sections } = useMemo(() => {
    if (!homeFeed?.sections) return { sections: [] as HomeFeedSection[], isTeen: false };
    const list = homeFeed.sections.filter(
      (section: HomeFeedSection) =>
        section.sectionKey !== 'CATEGORIES' && section.sectionKey !== 'CONTINUE' && (section.items?.length ?? 0) > 0,
    );
    // Under 18 (the server marks romance characters ageRestricted): Learn & Earn first, Love & Romance third —
    // still shown (blurred, "18+ only"), just not the first thing (owner's decision, 19 Oct 2026).
    const teen = list.some((section) => (section.items ?? []).some((item: { ageRestricted?: boolean }) => item.ageRestricted));
    const TEEN_ORDER: Record<string, number> = { 'learn-earn': 1, astrology: 2, love: 3 };
    const ORDER: Record<string, number> = {
      love: 1,
      astrology: 2,
      'learn-earn': 3,
      friendship: 4,
      health: 5,
      coaching: 6,
      wisdom: 7,
      professionals: 8,
      neighbours: 9,
    };
    const sorted = list.sort((a, b) => {
      const slugA = (a.id || '').replace('section_cat_', '').toLowerCase();
      const slugB = (b.id || '').replace('section_cat_', '').toLowerCase();
      const orderA = (teen ? TEEN_ORDER[slugA] : undefined) ?? ORDER[slugA] ?? 99;
      const orderB = (teen ? TEEN_ORDER[slugB] : undefined) ?? ORDER[slugB] ?? 99;
      return orderA - orderB;
    });
    return { sections: sorted, isTeen: teen };
  }, [homeFeed]);

  const active = sections.find((s) => s.id === activeSectionId) ?? sections[0];

  // Today's pick: a featured character they haven't talked to yet (changes daily), never an 18+ one.
  const pick = useMemo(() => {
    const talked = new Set(recentChats.map((c) => c.character.id));
    const all = sections.flatMap((s) => (s.items ?? []) as CharacterCatalogItem[]).filter((c) => !ageRestricted(c));
    const seen = new Set<string>();
    const unique = all.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
    const fresh = unique.filter((c) => !talked.has(c.id));
    const pool = fresh.filter((c) => c.isFeatured).length ? fresh.filter((c) => c.isFeatured) : fresh.length ? fresh : unique;
    return pool.length ? pool[dayOfYear() % pool.length] : undefined;
  }, [sections, recentChats]);

  const header = (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={styles.greeting}>{greetingFor(new Date().getHours())}</Text>
        <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
          {firstName ?? 'Loveek'}
        </Text>
      </View>
      <RoundButton icon="search" label="Search" onPress={() => navigation.navigate('Search')} />
      <CoinPill coins={coins} onPress={() => setCoinStoreOpen(true)} />
    </View>
  );

  if (isLoading && !homeFeed) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + 4 }]}>
        {header}
        <View style={styles.skeletonWrap}>
          <Skeleton height={300} borderRadius={radius.xxl} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[72, 96, 120, 84].map((w) => (
              <Skeleton key={w} width={w} height={36} borderRadius={18} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: GRID_GAP }}>
            <Skeleton width={cardWidth} height={cardHeight} borderRadius={radius.xl} />
            <Skeleton width={cardWidth} height={cardHeight} borderRadius={radius.xl} />
          </View>
        </View>
      </View>
    );
  }

  if (isError && !homeFeed) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
        <ErrorState type="network" title="Unable to load feed" message="Please check your connection." onRetry={() => refetch()} />
      </View>
    );
  }

  const items: CharacterCatalogItem[] = (active?.items ?? []) as CharacterCatalogItem[];
  const activeSlug = (active?.id || '').replace('section_cat_', '');

  return (
    <View style={[styles.container, { paddingTop: insets.top + 4 }]}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + layout.tabBarClearance }]}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[3]}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.textPrimary} />}
      >
        {header}
        <View>
          <RecentChatsRow chats={recentChats} />
        </View>

        {/* Today's pick: one big card you can chat from right away. */}
        {pick ? (
          <FadeIn index={0}>
            <PressableScale
              style={[styles.pick, { height: Math.min(contentWidth * 0.95, 400) }]}
              scaleTo={0.985}
              onPress={() => handleOpenCharacter(pick)}
              accessibilityRole="button"
              accessibilityLabel={`Picked for you: ${pick.name}. Open profile`}
            >
              <FallbackImage
                uris={[thumb(pick.coverImageUrl, Math.round(contentWidth)), thumb(pick.avatarUrl, Math.round(contentWidth))]}
                name={pick.name}
                style={StyleSheet.absoluteFill}
                fadeDuration={150}
              />
              <BottomFade height={260} />
              <View style={styles.pickBody}>
                <Text style={styles.pickKicker}>Picked for you</Text>
                <View style={styles.pickNameRow}>
                  <Text style={styles.pickName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {pick.name}
                  </Text>
                  <OnlineDot size={9} />
                </View>
                {pick.tagline ? (
                  <Text style={styles.pickTagline} numberOfLines={2}>
                    {pick.tagline}
                  </Text>
                ) : null}
                <View style={styles.pickActions}>
                  <Button label="Say hi" size="sm" onPress={() => handleSayHi(pick)} style={styles.pickBtn} />
                  <Button label="Profile" size="sm" variant="secondary" onPress={() => handleOpenCharacter(pick)} style={styles.pickBtnGhost} />
                </View>
              </View>
            </PressableScale>
          </FadeIn>
        ) : (
          <View />
        )}

        {/* Categories: stays pinned while you scroll the grid. */}
        <View style={styles.chipBar}>
          <ChipRow>
            {sections.map((section) => (
              <Chip
                key={section.id}
                label={chipLabelFor(section)}
                selected={section.id === active?.id}
                onPress={() => setActiveSectionId(section.id)}
              />
            ))}
          </ChipRow>
        </View>

        {active ? (
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle} numberOfLines={1}>
              {cleanTitle(active.title || 'For you')}
            </Text>
            <Text
              style={styles.seeAll}
              onPress={() => handleOpenCategory(activeSlug, active.title)}
              accessibilityRole="link"
            >
              See all
            </Text>
          </View>
        ) : null}

        <View style={styles.grid}>
          {items.map((char, i) => {
            const hashtags = getCharacterHashtags(char);
            const locked = ageRestricted(char);
            return (
              <FadeIn key={`${active?.id}-${char.id}`} index={Math.min(i, 6)}>
                <PressableScale
                  style={[styles.card, { width: cardWidth, height: cardHeight }]}
                  onPress={() => openIfAllowed(char, handleOpenCharacter)}
                  accessibilityRole="button"
                  accessibilityLabel={locked ? `${char.name}, 18+ only` : `Open ${char.name}`}
                >
                  <FallbackImage
                    uris={[thumb(char.coverImageUrl, cardWidth), thumb(char.avatarUrl, cardWidth)]}
                    name={char.name}
                    style={styles.cardImage}
                    fadeDuration={150}
                    blurRadius={locked ? AGE_BLUR_RADIUS : 0}
                  />
                  {locked && <AgeRestrictedBadge />}
                  <BottomFade height={cardHeight * 0.55} />
                  <View style={styles.cardBottom}>
                    <View style={styles.nameRow}>
                      <Text style={styles.cardName} numberOfLines={1} maxFontSizeMultiplier={1.1} adjustsFontSizeToFit minimumFontScale={0.85}>
                        {char.name}
                      </Text>
                      <OnlineDot size={6} />
                    </View>
                    <Text style={styles.cardTags} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                      {hashtags.join(' · ')}
                    </Text>
                  </View>
                </PressableScale>
              </FadeIn>
            );
          })}
        </View>

        {active && items.length >= 4 ? (
          <View style={styles.more}>
            <Button
              label={`See all in ${chipLabelFor(active)}`}
              variant="secondary"
              onPress={() => handleOpenCategory(activeSlug, active.title)}
              fullWidth
            />
          </View>
        ) : null}

        {sections.length === 0 && !isLoading && (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No one here yet</Text>
            <Text style={styles.emptySubtitle}>Pull down to refresh</Text>
          </View>
        )}
      </ScrollView>
      <CoinStoreSheet visible={coinStoreOpen} onClose={() => setCoinStoreOpen(false)} />
    </View>
  );
};

function getCharacterHashtags(char: CharacterCatalogItem): string[] {
  const name = (char.name || '').toLowerCase();
  const cat = (char.category || '').toLowerCase();
  const tagline = (char.tagline || '').toLowerCase();
  const archetype = (char.archetype || '').toLowerCase();
  const occupation = (char.occupation || '').toLowerCase();

  // Explicit companion mappings
  if (name.includes('simran')) return ['#dating', '#coach'];
  if (name.includes('aarav')) return ['#boyfriend', '#love'];
  if (name.includes('ritika')) return ['#possessive', '#romance'];
  if (name.includes('maya')) return ['#psychology', '#empathy'];
  if (name.includes('ananya')) return ['#wellness', '#guidance'];
  if (name.includes('priya')) return ['#friendship', '#romance'];
  if (name.includes('muskan')) return ['#companion', '#love'];
  if (name.includes('meera')) return ['#mentor', '#wisdom'];
  if (name.includes('joel')) return ['#fitness', '#coach'];
  if (name.includes('natasha')) return ['#gym', '#partner'];
  if (name.includes('shreya')) return ['#instagram', '#reels'];
  if (name.includes('sakshi')) return ['#astrology', '#tarot'];
  if (name.includes('rohan')) return ['#freelancing', '#upwork'];
  if (name.includes('arjun')) return ['#career', '#resume'];
  if (name.includes('dev')) return ['#coding', '#tech'];
  if (name.includes('jiya')) return ['#english', '#fluency'];
  if (name.includes('aditya')) return ['#business', '#startup'];
  if (name.includes('raj')) return ['#wealth', '#trading'];
  if (name.includes('sandeep')) return ['#life', '#wisdom'];

  if (char.tags && char.tags.length > 0) {
    const list = char.tags
      .slice(0, 2)
      .map((t) => {
        let raw = (t.displayName || t.slug || t.name).toLowerCase().replace(/[^a-z0-9]/g, '');
        if (raw.length > 9) raw = raw.substring(0, 9);
        return `#${raw}`;
      })
      .filter(Boolean);
    if (list.length > 0) return list;
  }

  if (cat.includes('love') || tagline.includes('boyfriend') || tagline.includes('girlfriend') || tagline.includes('partner') || archetype.includes('romantic')) {
    if (tagline.includes('boyfriend') || archetype.includes('boyfriend')) return ['#boyfriend', '#love'];
    if (tagline.includes('girlfriend') || archetype.includes('girlfriend')) return ['#girlfriend', '#love'];
    return ['#love', '#romance'];
  }

  if (cat.includes('astro') || tagline.includes('astro') || tagline.includes('tarot') || tagline.includes('vedic')) {
    return ['#astrology', '#tarot'];
  }

  if (cat.includes('learn') || cat.includes('earn') || cat.includes('coaching') || cat.includes('business')) {
    if (tagline.includes('dating') || tagline.includes('attraction')) return ['#dating', '#coach'];
    if (tagline.includes('code') || tagline.includes('developer') || occupation.includes('engineer')) return ['#coding', '#tech'];
    if (tagline.includes('design') || tagline.includes('freelance')) return ['#freelancing', '#design'];
    if (tagline.includes('business') || tagline.includes('startup')) return ['#business', '#startup'];
    return ['#learning', '#growth'];
  }

  if (cat.includes('friend')) return ['#friendship', '#chat'];
  if (cat.includes('health') || cat.includes('wellness')) return ['#fitness', '#health'];
  if (cat.includes('wisdom') || cat.includes('mentor')) return ['#mentor', '#guidance'];

  const words = `${archetype} ${occupation} ${tagline}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 3 && w !== 'companion' && w !== 'partner' && w !== 'from');

  if (words.length >= 2) {
    return [`#${words[0].substring(0, 9)}`, `#${words[1].substring(0, 9)}`];
  } else if (words.length === 1) {
    return [`#${words[0].substring(0, 9)}`, '#ai'];
  }

  return ['#love', '#ai'];
}


const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  scrollView: { flex: 1 },
  scrollContent: { maxWidth: 720, width: '100%', alignSelf: 'center' },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: layout.gutter,
    paddingTop: 6,
    paddingBottom: 14,
  },
  greeting: { ...typography.footnote, color: C.textSecondary },
  name: { ...typography.title, fontSize: 24, lineHeight: 30, fontWeight: '800', color: C.textPrimary },

  skeletonWrap: { paddingHorizontal: layout.gutter, gap: 16, marginTop: 8 },

  pick: {
    marginHorizontal: layout.gutter,
    marginTop: 14,
    borderRadius: radius.xxl,
    overflow: 'hidden',
    backgroundColor: C.surfaceElevated,
  },
  pickBody: { position: 'absolute', left: 18, right: 18, bottom: 18 },
  pickKicker: { ...typography.caption, color: C.textSecondary },
  pickNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  pickName: { ...typography.display, fontSize: 28, lineHeight: 34, color: C.textPrimary, flexShrink: 1 },
  pickTagline: { ...typography.footnote, fontSize: 14, color: C.textSecondary, marginTop: 4 },
  pickActions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  pickBtn: { paddingHorizontal: 22 },
  pickBtnGhost: { backgroundColor: 'rgba(0,0,0,0.35)', borderColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 18 },

  chipBar: { backgroundColor: C.background, paddingTop: 18, paddingBottom: 10 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.gutter,
    paddingTop: 4,
    paddingBottom: 12,
  },
  sectionTitle: { ...typography.headline, fontSize: 19, lineHeight: 24, fontWeight: '700', color: C.textPrimary, flexShrink: 1 },
  seeAll: { fontSize: 14, fontWeight: '600', color: C.textSecondary, paddingVertical: 4, paddingLeft: 12 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP, paddingHorizontal: layout.gutter },
  card: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: C.surfaceElevated },
  cardImage: { width: '100%', height: '100%' },
  cardBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingBottom: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardName: {
    fontSize: 16,
    fontWeight: '800',
    color: C.textPrimary,
    flexShrink: 1,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  cardTags: { fontSize: 11.5, color: C.textSecondary, marginTop: 3 },
  more: { paddingHorizontal: layout.gutter, marginTop: 18 },

  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, paddingHorizontal: 20 },
  emptyTitle: { ...typography.headline, color: C.textPrimary, marginBottom: 6 },
  emptySubtitle: { ...typography.footnote, color: C.textSecondary },
});
