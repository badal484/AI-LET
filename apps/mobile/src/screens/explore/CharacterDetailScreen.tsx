import { AGE_BLUR_RADIUS, AgeRestrictedBadge, ageRestricted, explainAgeRestricted } from '../../components/common/AgeRestricted.js';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  Share,
  TextInput,
  useWindowDimensions,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { DiscoveryApi } from '../../services/api/discoveryApi.js';
import { ConversationApi } from '../../services/api/conversationApi.js';
import { ModerationApi } from '../../services/api/moderationApi.js';
import { useDiscoveryStore } from '../../stores/discoveryStore.js';
import type { RootStackParamList } from '../../navigation/types.js';
import {
  Badge,
  IconButton,
  ModalDialog,
  ToastService,
  Skeleton,
  ErrorState,
  Icon,
  Button,
  OnlineDot,
  SectionLabel,
  StatTile,
} from '../../components/common/index.js';
import { BottomFade } from '../../components/common/BottomFade.js';
import { darkThemeColors, spacing, radius, layout, typography } from '../../theme/index.js';
import type { CharacterCatalogItem, ReportReasonCode } from '@ai-companion/types';
import { Analytics } from '../../services/analytics/AnalyticsSDK.js';
import { AppAlert } from '../../components/common/AppDialog.js';
import { GradientFill } from '../../components/common/GradientFill.js';
import { FallbackImage } from '../../components/common/FallbackImage.js';
import { thumb, prefetchImages } from '../../utils/thumb.js';

type NavigationProp = StackNavigationProp<RootStackParamList>;

const GALLERY_GAP = 8;

const REPORT_REASON_LABEL: Record<ReportReasonCode, string> = {
  UNSAFE: 'Unsafe',
  HARASSMENT: 'Harassment',
  IMPERSONATION: 'Pretends to be someone',
  COPYRIGHT: 'Copyright',
  SEXUAL_CONTENT: 'Sexual content',
  SPAM: 'Spam',
  OTHER: 'Something else',
} as Record<ReportReasonCode, string>;
type DetailRouteProp = RouteProp<RootStackParamList, 'CharacterDetail'>;

const LANGUAGE_NAMES: Record<string, string> = { en: 'English', hinglish: 'Hinglish', hi: 'Hindi', english: 'English', hindi: 'Hindi' };

export const CharacterDetailScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<DetailRouteProp>();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [photoIndex, setPhotoIndex] = useState(0);
  // Once the photo has scrolled away, the buttons get a solid black bar so text never runs under them.
  const [scrolledPastPhoto, setScrolledPastPhoto] = useState(false);
  const galleryCols = screenWidth >= 900 ? 5 : screenWidth >= 600 ? 4 : 3;
  const galleryTile = Math.floor((screenWidth - spacing.lg * 2 - GALLERY_GAP * (galleryCols - 1)) / galleryCols);

  const identifier = route.params.characterSlug || route.params.characterId;
  const { favoriteIds, toggleFavoriteOptimistic } = useDiscoveryStore();

  const { data: profile, isLoading, isError } = useQuery({
    queryKey: ['discovery', 'character', identifier],
    queryFn: () => DiscoveryApi.getCharacterProfile(identifier),
  });

  // One view per character page open (feeds creator analytics).
  const viewedCharacterId = profile?.id;
  useEffect(() => {
    if (viewedCharacterId) {
      Analytics.trackCharacterViewed(viewedCharacterId);
      if (Array.isArray(profile?.galleryImages)) {
        const valid = (profile.galleryImages as string[]).filter(u => typeof u === 'string' && u.startsWith('http'));
        prefetchImages(valid.slice(0, 6), galleryTile);
      }
    }
  }, [viewedCharacterId, profile?.galleryImages, galleryTile]);

  const isFavorited = profile?.id
    ? favoriteIds.has(profile.id) || profile.isFavorite
    : false;

  const favoriteMutation = useMutation({
    mutationFn: ({ charId, fav }: { charId: string; fav: boolean }) =>
      DiscoveryApi.toggleFavorite(charId, fav),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['discovery', 'favorites'] });
    },
  });

  const handleToggleFavorite = () => {
    if (!profile?.id) return;
    const nextState = toggleFavoriteOptimistic(profile.id);
    favoriteMutation.mutate({ charId: profile.id, fav: nextState });
    ToastService.show({
      message: nextState ? 'Added to favorites' : 'Removed from favorites',
      type: 'info',
      duration: 1500,
    });
  };

  const handleShare = async () => {
    if (!profile) return;
    try {
      await Share.share({
        title: `${profile.name} on Loveek`,
        message: `Meet ${profile.name} on Loveek — ${profile.tagline}\nhttps://play.google.com/store/apps/details?id=com.aicompanionmobile`,
      });
    } catch {
      // Ignore share cancel
    }
  };

  const handleStartChat = async (initialPrompt?: string) => {
    if (!profile) return;
    // Romance character and they're under 18: no chat (the server refuses it too).
    if (ageRestricted(profile)) {
      explainAgeRestricted(profile.name);
      return;
    }

    if (profile.isLockedForUser) {
      navigation.navigate('Paywall', { feature: 'premium_characters' });
      return;
    }

    try {
      if (profile.existingConversationId) {
        navigation.navigate('Chat', {
          characterId: profile.id,
          conversationId: profile.existingConversationId,
          initialPrompt,
          characterName: profile.name,
          characterAvatarUrl: profile.avatarUrl,
          characterSlug: profile.slug,
        });
        return;
      }

      const conversation = await ConversationApi.createConversation(profile.id);
      navigation.navigate('Chat', {
        characterId: profile.id,
        conversationId: conversation.id,
        initialPrompt,
        characterName: profile.name,
        characterAvatarUrl: profile.avatarUrl,
        characterSlug: profile.slug,
      });
    } catch {
      navigation.navigate('Chat', {
        characterId: profile.id,
        initialPrompt,
        characterName: profile.name,
        characterAvatarUrl: profile.avatarUrl,
        characterSlug: profile.slug,
      });
    }
  };

  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReasonCode>('UNSAFE');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [brokenPhotos, setBrokenPhotos] = useState<string[]>([]);

  const handleSubmitReport = async () => {
    if (!profile) return;
    if (reportDetails.trim().length < 10) {
      AppAlert.alert('A little more detail', 'Please write at least 10 characters about what happened.');
      return;
    }

    try {
      setReportSubmitting(true);
      await ModerationApi.submitReport({
        characterId: profile.id,
        reasonCode: reportReason,
        details: reportDetails,
      });
      setReportModalVisible(false);
      setReportDetails('');
      ToastService.show({
        message: 'Thanks — our team will look into it.',
        type: 'success',
      });
    } catch (err: any) {
      AppAlert.alert('Couldn’t send the report', err.message || 'Please try again in a moment.');
    } finally {
      setReportSubmitting(false);
    }
  };

  const handleOpenSimilar = (char: CharacterCatalogItem) => {
    navigation.push('CharacterDetail', {
      characterId: char.id,
      characterSlug: char.slug,
    });
  };

  if (isLoading || !profile) {
    return (
      <View style={styles.container}>
        <View style={styles.heroContainer}>
          <Skeleton height={280} />
        </View>
        <View style={{ padding: spacing.lg }}>
          <Skeleton.Line width="60%" height={26} style={{ marginBottom: spacing.sm }} />
          <Skeleton.Line width="90%" height={16} style={{ marginBottom: spacing.md }} />
          <Skeleton.Card height={120} />
        </View>
      </View>
    );
  }

  if (isError) {
    return (
      <View style={styles.container}>
        <ErrorState
          type="general"
          title="Profile not found"
          message="This profile may have been updated or removed."
          onRetry={() => navigation.goBack()}
          retryLabel="Go back"
        />
      </View>
    );
  }

  const aboutRaw = (profile.longDescription || profile.shortDescription || '').trim();
  const about = aboutRaw && aboutRaw !== profile.tagline?.trim() ? aboutRaw : '';
  const starters = profile.conversationStarters.slice(0, 2);
  const tags = profile.tags.slice(0, 4);
  const galleryImages: unknown = profile.galleryImages;
  const gallery = Array.isArray(galleryImages)
    ? galleryImages.filter((u): u is string => typeof u === 'string' && u.startsWith('http') && !brokenPhotos.includes(u)).slice(0, 12)
    : [];

  const photos = [profile.coverImageUrl || profile.avatarUrl, ...gallery].filter((u, i, arr): u is string => !!u && arr.indexOf(u) === i);
  const heroHeight = Math.round(Math.min(screenHeight * 0.62, screenWidth * 1.35));
  const language = (profile.communication?.primaryLanguage || '').trim();
  const facts = [
    language ? { value: LANGUAGE_NAMES[language.toLowerCase()] ?? language, label: 'speaks' } : null,
    profile.age ? { value: String(profile.age), label: 'age' } : null,
  ].filter((f): f is { value: string; label: string } => !!f);

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const past = e.nativeEvent.contentOffset.y > heroHeight - insets.top - 90;
          if (past !== scrolledPastPhoto) setScrolledPastPhoto(past);
        }}
        contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}
        showsVerticalScrollIndicator={false}
      >
        {/* Full-width photos you swipe through (cover first, then their own gallery). */}
        <View style={[styles.heroContainer, { height: heroHeight }]}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setPhotoIndex(Math.round(e.nativeEvent.contentOffset.x / screenWidth))}
          >
            {photos.map((uri, idx) =>
              idx === 0 ? (
                <FallbackImage
                  key={uri}
                  uris={[thumb(uri, 720), thumb(profile.avatarUrl, 720)]}
                  name={profile.name}
                  style={{ width: screenWidth, height: heroHeight }}
                  blurRadius={ageRestricted(profile) ? AGE_BLUR_RADIUS : 0}
                  initialSize={72}
                />
              ) : (
                // Their own photos; one that fails to load is dropped (never a stock filler).
                <Image
                  key={uri}
                  source={{ uri: thumb(uri, 720) || '', cache: 'force-cache' }}
                  style={{ width: screenWidth, height: heroHeight }}
                  resizeMode="cover"
                  blurRadius={ageRestricted(profile) ? AGE_BLUR_RADIUS : 0}
                  onError={() => setBrokenPhotos((b) => [...b, uri])}
                  accessibilityLabel={`Photo ${idx + 1} of ${profile.name}`}
                />
              ),
            )}
          </ScrollView>
          <BottomFade height={heroHeight * 0.45} />
          {ageRestricted(profile) && <AgeRestrictedBadge />}
          {photos.length > 1 ? (
            <View style={[styles.pageDots, { top: insets.top + 62 }]} pointerEvents="none">
              {photos.map((uri, idx) => (
                <View key={uri} style={[styles.pageDot, idx === photoIndex && styles.pageDotOn]} />
              ))}
            </View>
          ) : null}
        </View>

        {/* The details, in a sheet that sits over the photo. */}
        <View style={styles.sheet}>
          <View style={styles.grab} />
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={2}>{profile.name}</Text>
            <OnlineDot size={9} />
          </View>
          <Text style={styles.metaLine} numberOfLines={1}>
            {[profile.occupation, profile.categoryDisplayName || profile.category].filter(Boolean).join(' · ')}
          </Text>
          {profile.tagline ? <Text style={styles.tagline}>{profile.tagline}</Text> : null}

          {facts.length > 0 ? (
            <View style={styles.factsRow}>
              {facts.map((f) => (
                <StatTile key={f.label} value={f.value} label={f.label} />
              ))}
            </View>
          ) : null}

          {/* Creator Attribution */}
          {profile.creator ? (
            <TouchableOpacity
              style={styles.creatorRow}
              onPress={() => navigation.navigate('CreatorProfile', { username: profile.creator!.username })}
              activeOpacity={0.8}
            >
              <Text style={styles.creatorLabel}>Created by</Text>
              <Text style={styles.creatorName}>@{profile.creator.username}</Text>
              {profile.creator.isVerified && (
                <Badge
                  label="Verified"
                  icon={<Icon name="check" size={10} color={darkThemeColors.accentText} />}
                  variant="verified"
                  size="sm"
                />
              )}
            </TouchableOpacity>
          ) : null}

          {/* One-tap first messages. */}
          {starters.length > 0 && (
            <View style={styles.sectionBlock}>
              <SectionLabel style={styles.sectionLabel}>Start with</SectionLabel>
              <View style={styles.startersWrap}>
                {starters.map((prompt, idx) => (
                  <TouchableOpacity key={idx} style={styles.starterPill} activeOpacity={0.8} onPress={() => handleStartChat(prompt)}>
                    <Text style={styles.starterPromptText} numberOfLines={2}>
                      “{prompt}”
                    </Text>
                    <Icon name="arrow-up" size={16} color={darkThemeColors.textPrimary} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* About: three lines, the rest on tap. */}
          {about ? (
            <View style={styles.sectionBlock}>
              <SectionLabel style={styles.sectionLabel}>About</SectionLabel>
              <Text style={styles.descriptionText} numberOfLines={aboutOpen ? undefined : 3}>
                {about}
              </Text>
              {about.length > 140 ? (
                <TouchableOpacity onPress={() => setAboutOpen((o) => !o)} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.moreText}>{aboutOpen ? 'Less' : 'More'}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {tags.length > 0 && (
            <View style={styles.tagsContainer}>
              {tags.map((tag) => (
                <View key={tag.id} style={styles.tagChip}>
                  <Text style={styles.tagChipText}>#{tag.displayName}</Text>
                </View>
              ))}
            </View>
          )}

          {profile.similarCharacters.length > 0 && (
            <View style={styles.sectionBlock}>
              <SectionLabel style={styles.sectionLabel}>You might also like</SectionLabel>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.similarScroll}>
                {profile.similarCharacters.map((sim) => (
                  <TouchableOpacity key={sim.id} style={styles.similarCard} activeOpacity={0.8} onPress={() => handleOpenSimilar(sim)}>
                    <FallbackImage
                      uris={[thumb(sim.coverImageUrl, 120), thumb(sim.avatarUrl, 120)]}
                      name={sim.name}
                      style={styles.similarImage}
                      blurRadius={ageRestricted(sim) ? AGE_BLUR_RADIUS : 0}
                    />
                    <Text style={styles.similarName} numberOfLines={1}>{sim.name}</Text>
                    <Text style={styles.similarCategory} numberOfLines={1}>{sim.categoryDisplayName || sim.category}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Back / report / share / like: pinned below the status bar, above the scrolling page (inside the
          scroll view they sat under the status bar on tall-status-bar phones and taps never reached them). */}
      {/* A soft dark fade behind the buttons, so page text scrolling under them stays out of the way. */}
      <View style={[styles.topScrim, { height: insets.top + 64 }, scrolledPastPhoto && styles.topScrimSolid]} pointerEvents="none">
        <GradientFill vertical colors={[['#000000', 0.55], ['#000000', 0]]} />
      </View>
      <View style={[styles.topActionsRow, { top: insets.top + 8 }]} pointerEvents="box-none">
        <IconButton
          icon="arrow-left"
          size="md"
          variant="glass"
          onPress={navigation.goBack}
          accessibilityLabel="Back"
        />
        <View style={styles.topRightActions}>
          <IconButton
            icon="flag"
            size="md"
            variant="glass"
            onPress={() => setReportModalVisible(true)}
            accessibilityLabel={`Report ${profile.name}`}
          />
          <IconButton
            icon="share"
            size="md"
            variant="glass"
            onPress={handleShare}
            accessibilityLabel="Share character"
          />
          <IconButton
            icon={isFavorited ? 'heart-filled' : 'heart'}
            size="md"
            variant="glass"
            onPress={handleToggleFavorite}
            accessibilityLabel={isFavorited ? 'Remove from favorites' : 'Add to favorites'}
            style={isFavorited ? styles.favoritedBtn : undefined}
          />
        </View>
      </View>

      {/* Report Modal Dialog */}
      <ModalDialog
        visible={reportModalVisible}
        title={`Report ${profile.name}`}
        description="Pick a reason and tell us what happened."
        primaryLabel="Send report"
        primaryVariant="danger"
        isPrimaryLoading={reportSubmitting}
        onPrimaryAction={handleSubmitReport}
        onClose={() => setReportModalVisible(false)}
      >
        <View style={styles.reasonPicker}>
          {(
            ['UNSAFE', 'HARASSMENT', 'IMPERSONATION', 'COPYRIGHT', 'SEXUAL_CONTENT', 'SPAM', 'OTHER'] as ReportReasonCode[]
          ).map((reason) => (
            <TouchableOpacity
              key={reason}
              style={[styles.reasonChip, reportReason === reason && styles.reasonChipActive]}
              onPress={() => setReportReason(reason)}
            >
              <Text style={[styles.reasonChipText, reportReason === reason && styles.reasonChipTextActive]}>
                {REPORT_REASON_LABEL[reason]}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TextInput
          style={styles.modalTextInput}
          placeholder="What went wrong? (at least 10 characters)"
          placeholderTextColor={darkThemeColors.textMuted}
          multiline
          numberOfLines={4}
          value={reportDetails}
          onChangeText={setReportDetails}
        />
      </ModalDialog>

      {/* Primary Sticky Bottom CTA */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom + 8, 20) }]}>
        <View style={styles.bottomBarInner}>
          <Button
            size="lg"
            fullWidth
            variant={profile.isLockedForUser && !ageRestricted(profile) ? 'premium' : 'primary'}
            onPress={() => handleStartChat()}
            label={
              ageRestricted(profile)
                ? '18+ only'
                : profile.isLockedForUser
                ? 'Unlock with Premium'
                : profile.existingConversationId
                ? `Continue with ${profile.name.split(' ')[0]}`
                : `Chat with ${profile.name.split(' ')[0]}`
            }
          />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: darkThemeColors.background },
  scrollView: { flex: 1 },
  heroContainer: { position: 'relative', backgroundColor: darkThemeColors.surface },
  pageDots: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 5 },
  pageDot: { width: 18, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)' },
  pageDotOn: { backgroundColor: darkThemeColors.textPrimary },
  topScrim: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 9, elevation: 9 },
  topScrimSolid: { backgroundColor: darkThemeColors.background, borderBottomWidth: 1, borderBottomColor: darkThemeColors.borderSubtle },
  topActionsRow: {
    position: 'absolute',
    zIndex: 10,
    elevation: 10,
    left: layout.gutter,
    right: layout.gutter,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topRightActions: { flexDirection: 'row', gap: 8 },
  favoritedBtn: { borderColor: darkThemeColors.danger },

  sheet: {
    marginTop: -36,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: darkThemeColors.background,
    paddingHorizontal: layout.gutter + 4,
    paddingTop: 10,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  grab: { width: 40, height: 4, borderRadius: 2, backgroundColor: darkThemeColors.borderStrong, alignSelf: 'center', marginBottom: 16 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { ...typography.display, color: darkThemeColors.textPrimary, flexShrink: 1 },
  metaLine: { ...typography.footnote, color: darkThemeColors.textSecondary, marginTop: 2 },
  tagline: { ...typography.body, color: darkThemeColors.textSecondary, marginTop: 10 },
  factsRow: { flexDirection: 'row', gap: 8, marginTop: 18 },

  creatorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 },
  creatorLabel: { ...typography.footnote, color: darkThemeColors.textMuted },
  creatorName: { ...typography.footnote, color: darkThemeColors.textPrimary, fontWeight: '700' },

  sectionBlock: { marginTop: 8 },
  sectionLabel: { marginTop: 18 },
  startersWrap: { gap: 8 },
  starterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: radius.lg,
    backgroundColor: darkThemeColors.surface,
    borderWidth: 1,
    borderColor: darkThemeColors.borderSubtle,
  },
  starterPromptText: { flex: 1, fontSize: 15, lineHeight: 21, color: darkThemeColors.textPrimary },
  descriptionText: { ...typography.body, color: darkThemeColors.textSecondary },
  moreText: { fontSize: 14, fontWeight: '700', color: darkThemeColors.textPrimary, marginTop: 6 },
  tagsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18 },
  tagChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: darkThemeColors.border },
  tagChipText: { fontSize: 13, color: darkThemeColors.textSecondary, fontWeight: '600' },

  similarScroll: { gap: 10, paddingRight: layout.gutter },
  similarCard: { width: 112 },
  similarImage: { width: 112, height: 148, borderRadius: radius.lg, backgroundColor: darkThemeColors.surfaceElevated },
  similarName: { fontSize: 14, fontWeight: '700', color: darkThemeColors.textPrimary, marginTop: 8 },
  similarCategory: { fontSize: 12, color: darkThemeColors.textSecondary, marginTop: 1 },

  reasonPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  reasonChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: darkThemeColors.border },
  reasonChipActive: { backgroundColor: darkThemeColors.accent, borderColor: darkThemeColors.accent },
  reasonChipText: { fontSize: 13, color: darkThemeColors.textSecondary, fontWeight: '600' },
  reasonChipTextActive: { color: darkThemeColors.accentText },
  modalTextInput: {
    minHeight: 96,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: darkThemeColors.border,
    backgroundColor: darkThemeColors.surfaceElevated,
    color: darkThemeColors.textPrimary,
    padding: 12,
    textAlignVertical: 'top',
    fontSize: 15,
  },

  bottomBar: {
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
  bottomBarInner: { maxWidth: 720, width: '100%', alignSelf: 'center' },
});
