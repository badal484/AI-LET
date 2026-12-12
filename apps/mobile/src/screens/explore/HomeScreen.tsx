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
import { Skeleton, ErrorState, Button, CoinPill, OnlineDot, RoundButton, Icon } from '../../components/common/index.js';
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

const ROW_GAP = 12;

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

/** Each category as a magazine section: a mood-led title and one line on who you'll meet there. */
const EDITORIAL: Record<string, { title: string; sub: string }> = {
  love: { title: 'Late-night talks', sub: 'Someone who stays up with you' },
  astrology: { title: 'What the stars say', sub: 'Kundli, tarot and your week ahead' },
  'learn-earn': { title: 'Learn something new', sub: 'Skills that pay — coding, English, freelancing' },
  friendship: { title: 'Just talk', sub: 'Friends for the everyday stuff' },
  health: { title: 'Feeling low?', sub: 'Fitness, food and a calmer mind' },
  coaching: { title: 'Get coached', sub: 'Career, dating and confidence' },
  wisdom: { title: 'Ask someone wiser', sub: 'Life advice without judgement' },
  professionals: { title: 'Ask a pro', sub: 'Straight answers from people who know' },
  neighbours: { title: 'Next door', sub: 'Familiar faces from the neighbourhood' },
};

const slugOf = (section: HomeFeedSection) => (section.id || '').replace('section_cat_', '').toLowerCase();

/**
 * Home as an editorial feed: who you already talk to, one big pick for today, then each category as a
 * themed section with a horizontal row; a wide "spotlight" card breaks up the rhythm after the second one.
 * Same feed and order rules as before (teens see Learn & Earn first; 18+ characters stay blurred).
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
  const displayName = useAuthStore((s) => s.user?.profile?.displayName ?? null);
  const firstName = displayName?.trim().split(/\s+/)[0] || null;
  const recentChats = useRecentChats();

  const { data: homeFeed, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ['discovery', 'home'],
    queryFn: () => DiscoveryApi.getHomeFeed(false),
  });

  const contentWidth = Math.min(width, 720);
  // About 2.5 cards in view on a phone (the cut-off card says "scroll me"), never tiny or huge.
  const cardWidth = Math.round(Math.max(124, Math.min(190, (contentWidth - layout.gutter) / 2.55 - ROW_GAP)));
  const cardHeight = Math.round(cardWidth * 1.3);

  useEffect(() => {
    if (homeFeed?.sections) {
      const urls: string[] = [];
      for (const section of homeFeed.sections) {
        for (const item of (section.items ?? []).slice(0, 4)) {
          const it = item as { coverImageUrl?: string; avatarUrl?: string };
          if (it.coverImageUrl) urls.push(it.coverImageUrl);
          else if (it.avatarUrl) urls.push(it.avatarUrl);
        }
      }
      prefetchImages(urls.slice(0, 24), cardWidth);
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

  const sections = useMemo(() => {
    if (!homeFeed?.sections) return [] as HomeFeedSection[];
    const list = homeFeed.sections.filter(
      (section: HomeFeedSection) =>
        section.sectionKey !== 'CATEGORIES' && section.sectionKey !== 'CONTINUE' && (section.items?.length ?? 0) > 0,
    );
    // Under 18 (the server marks romance characters ageRestricted): Learn & Earn first, Love & Romance third —
    // still shown (blurred, "18+ only"), just not the first thing (owner's decision, 19 Oct 2026).
    const teen = list.some((section) => (section.items ?? []).some((item: { ageRestricted?: boolean }) => item.ageRestricted));
    const TEEN_ORDER: Record<string, number> = { 'learn-earn': 1, astrology: 2, love: 3 };
    const ORDER: Record<string, number> = { love: 1, astrology: 2, 'learn-earn': 3, friendship: 4, health: 5, coaching: 6, wisdom: 7, professionals: 8, neighbours: 9 };
    return list.sort((a, b) => {
      const orderA = (teen ? TEEN_ORDER[slugOf(a)] : undefined) ?? ORDER[slugOf(a)] ?? 99;
      const orderB = (teen ? TEEN_ORDER[slugOf(b)] : undefined) ?? ORDER[slugOf(b)] ?? 99;
      return orderA - orderB;
    });
  }, [homeFeed]);

  // Today's pick: a featured character they haven't talked to yet (changes daily), never an 18+ one.
  const { pick, spotlight } = useMemo(() => {
    const talked = new Set(recentChats.map((c) => c.character.id));
    const all = sections.flatMap((s) => (s.items ?? []) as CharacterCatalogItem[]).filter((c) => !ageRestricted(c));
    const seen = new Set<string>();
    const unique = all.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
    const fresh = unique.filter((c) => !talked.has(c.id));
    const pool = fresh.filter((c) => c.isFeatured).length ? fresh.filter((c) => c.isFeatured) : fresh.length ? fresh : unique;
    const p = pool.length ? pool[dayOfYear() % pool.length] : undefined;
    // A second face for the mid-feed spotlight: someone new, from a different category than the pick.
    const rest = (fresh.length ? fresh : unique).filter((c) => c.id !== p?.id && c.category !== p?.category);
    const sp = rest.length ? rest[(dayOfYear() * 7) % rest.length] : undefined;
    return { pick: p, spotlight: sp };
  }, [sections, recentChats]);

  const header = (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={styles.greeting}>
          {greetingFor(new Date().getHours())}
          {firstName ? `, ${firstName}` : ''}
        </Text>
        <Text style={styles.wordmark} accessibilityRole="header">
          Loveek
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
          <Skeleton height={Math.min(contentWidth * 1.05, 460)} borderRadius={radius.xxl} />
          <Skeleton width={180} height={22} borderRadius={6} />
          <View style={{ flexDirection: 'row', gap: ROW_GAP }}>
            {[0, 1, 2].map((k) => (
              <Skeleton key={k} width={cardWidth} height={cardHeight} borderRadius={radius.xl} />
            ))}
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

  const heroHeight = Math.round(Math.min(contentWidth * 1.08, 480));

  const sectionView = (section: HomeFeedSection, index: number) => {
    const slug = slugOf(section);
    const ed = EDITORIAL[slug];
    const title = ed?.title ?? cleanTitle(section.title || 'For you');
    const items = ((section.items ?? []) as CharacterCatalogItem[]).slice(0, 10);
    return (
      <View key={section.id} style={styles.section}>
        <PressableScale
          style={styles.sectionHead}
          scaleTo={0.99}
          onPress={() => handleOpenCategory(slug, section.title)}
          accessibilityRole="button"
          accessibilityLabel={`${title}. See all`}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionKicker}>{cleanTitle(section.title || '')}</Text>
            <Text style={styles.sectionTitle} numberOfLines={1}>
              {title}
            </Text>
            {ed?.sub ? (
              <Text style={styles.sectionSub} numberOfLines={1}>
                {ed.sub}
              </Text>
            ) : null}
          </View>
          <View style={styles.seeAll}>
            <Icon name="chevron-right" size={18} color={C.textPrimary} />
          </View>
        </PressableScale>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}
          decelerationRate="fast"
          snapToInterval={cardWidth + ROW_GAP}
          snapToAlignment="start"
        >
          {items.map((char, i) => {
            const locked = ageRestricted(char);
            return (
              <FadeIn key={char.id} index={Math.min(i + index, 6)}>
                <PressableScale
                  style={{ width: cardWidth }}
                  onPress={() => openIfAllowed(char, handleOpenCharacter)}
                  accessibilityRole="button"
                  accessibilityLabel={locked ? `${char.name}, 18+ only` : `Open ${char.name}`}
                >
                  <View style={[styles.card, { height: cardHeight }]}>
                    <FallbackImage
                      uris={[thumb(char.coverImageUrl, cardWidth), thumb(char.avatarUrl, cardWidth)]}
                      name={char.name}
                      style={styles.cardImage}
                      fadeDuration={150}
                      blurRadius={locked ? AGE_BLUR_RADIUS : 0}
                    />
                    {locked && <AgeRestrictedBadge />}
                  </View>
                  <View style={styles.nameRow}>
                    <Text style={styles.cardName} numberOfLines={1} maxFontSizeMultiplier={1.15}>
                      {char.name}
                    </Text>
                    <OnlineDot size={6} />
                  </View>
                  <Text style={styles.cardTags} numberOfLines={1} maxFontSizeMultiplier={1.15}>
                    {getCharacterHashtags(char).join(' · ')}
                  </Text>
                </PressableScale>
              </FadeIn>
            );
          })}
        </ScrollView>
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 4 }]}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + layout.tabBarClearance }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.textPrimary} />}
      >
        {header}
        <RecentChatsRow chats={recentChats} />

        {pick ? (
          <FadeIn index={0}>
            <PressableScale
              style={[styles.hero, { height: heroHeight }]}
              scaleTo={0.985}
              onPress={() => handleOpenCharacter(pick)}
              accessibilityRole="button"
              accessibilityLabel={`Today's pick: ${pick.name}. Open profile`}
            >
              <FallbackImage
                uris={[thumb(pick.coverImageUrl, Math.round(contentWidth)), thumb(pick.avatarUrl, Math.round(contentWidth))]}
                name={pick.name}
                style={StyleSheet.absoluteFill}
                fadeDuration={150}
              />
              <BottomFade height={heroHeight * 0.62} />
              <View style={styles.heroTop}>
                <Text style={styles.heroIssue}>TODAY'S PICK</Text>
              </View>
              <View style={styles.heroBody}>
                <View style={styles.heroNameRow}>
                  <Text style={styles.heroName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                    {pick.name}
                  </Text>
                  <OnlineDot size={10} />
                </View>
                {pick.tagline ? (
                  <Text style={styles.heroTagline} numberOfLines={2}>
                    {pick.tagline}
                  </Text>
                ) : null}
                <View style={styles.heroActions}>
                  <Button label="Say hi" size="sm" onPress={() => handleSayHi(pick)} style={styles.heroBtn} />
                  <Button label="Profile" size="sm" variant="secondary" onPress={() => handleOpenCharacter(pick)} style={styles.heroBtnGhost} />
                </View>
              </View>
            </PressableScale>
          </FadeIn>
        ) : null}

        {sections.map((section, i) => (
          <React.Fragment key={section.id}>
            {sectionView(section, i)}
            {i === 1 && spotlight ? (
              <PressableScale
                style={styles.spotlight}
                scaleTo={0.985}
                onPress={() => handleOpenCharacter(spotlight)}
                accessibilityRole="button"
                accessibilityLabel={`Spotlight: ${spotlight.name}. Open profile`}
              >
                <FallbackImage
                  uris={[thumb(spotlight.avatarUrl, 120), thumb(spotlight.coverImageUrl, 120)]}
                  name={spotlight.name}
                  style={styles.spotlightImage}
                  fadeDuration={150}
                />
                <View style={styles.spotlightBody}>
                  <Text style={styles.sectionKicker}>Spotlight</Text>
                  <Text style={styles.spotlightName} numberOfLines={1}>
                    {spotlight.name}
                  </Text>
                  {spotlight.tagline ? (
                    <Text style={styles.spotlightTagline} numberOfLines={2}>
                      {spotlight.tagline}
                    </Text>
                  ) : null}
                </View>
                <Button label="Say hi" size="sm" onPress={() => handleSayHi(spotlight)} />
              </PressableScale>
            ) : null}
          </React.Fragment>
        ))}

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

  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: layout.gutter, paddingTop: 6, paddingBottom: 12 },
  greeting: { ...typography.footnote, color: C.textSecondary },
  wordmark: { fontSize: 28, lineHeight: 34, fontWeight: '900', letterSpacing: -1, color: C.textPrimary },

  skeletonWrap: { paddingHorizontal: layout.gutter, gap: 16, marginTop: 8 },

  hero: { marginHorizontal: layout.gutter, marginTop: 14, borderRadius: radius.xxl, overflow: 'hidden', backgroundColor: C.surfaceElevated },
  heroTop: { position: 'absolute', top: 16, left: 18 },
  heroIssue: {
    ...typography.caption,
    color: C.textPrimary,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    overflow: 'hidden',
  },
  heroBody: { position: 'absolute', left: 20, right: 20, bottom: 20 },
  heroNameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroName: { ...typography.display, fontSize: 40, lineHeight: 46, letterSpacing: -1.2, color: C.textPrimary, flexShrink: 1 },
  heroTagline: { fontSize: 15, lineHeight: 21, color: C.textSecondary, marginTop: 6 },
  heroActions: { flexDirection: 'row', gap: 8, marginTop: 16 },
  heroBtn: { paddingHorizontal: 24 },
  heroBtnGhost: { backgroundColor: 'rgba(0,0,0,0.35)', borderColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 18 },

  section: { marginTop: 30 },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: layout.gutter, paddingBottom: 12, gap: 12 },
  sectionKicker: { ...typography.caption, color: C.textMuted, marginBottom: 3 },
  sectionTitle: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.5, color: C.textPrimary },
  sectionSub: { fontSize: 13.5, lineHeight: 18, color: C.textSecondary, marginTop: 2 },
  seeAll: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { paddingHorizontal: layout.gutter, gap: ROW_GAP },
  card: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: C.surfaceElevated },
  cardImage: { width: '100%', height: '100%' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  cardName: { fontSize: 15, fontWeight: '700', color: C.textPrimary, flexShrink: 1 },
  cardTags: { fontSize: 12, color: C.textSecondary, marginTop: 2 },

  spotlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginHorizontal: layout.gutter,
    marginTop: 30,
    padding: 14,
    borderRadius: radius.xl,
    backgroundColor: C.surfaceElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  spotlightImage: { width: 64, height: 64, borderRadius: 32 },
  spotlightBody: { flex: 1 },
  spotlightName: { fontSize: 17, fontWeight: '800', color: C.textPrimary },
  spotlightTagline: { fontSize: 13, lineHeight: 18, color: C.textSecondary, marginTop: 2 },

  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, paddingHorizontal: 20 },
  emptyTitle: { ...typography.headline, color: C.textPrimary, marginBottom: 6 },
  emptySubtitle: { ...typography.footnote, color: C.textSecondary },
});
