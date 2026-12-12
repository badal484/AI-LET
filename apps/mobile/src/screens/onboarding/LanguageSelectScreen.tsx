import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOnboardingStore } from '../../stores/onboardingStore.js';
import { useAuthStore } from '../../stores/authStore.js';
import { ToastService } from '../../components/common/Toast.js';
import { Button, OptionCard, RoundButton, StepBars } from '../../components/common/index.js';
import { tapFeedback } from '../../utils/motion.js';

import { darkThemeColors, radius, typography } from '../../theme/index.js';
const LOGO = require('../../assets/brand/logo.png');
const MIN_AGE = 13; // same as the server (users/ageGate.ts)

// Each with a sample of how their first message will sound.
const LANGUAGES = [
  { code: 'hinglish', name: 'Hinglish', sub: 'Hindi + English, the way we text', preview: 'Hey! Aaj ka din kaisa tha? 😊' },
  { code: 'en', name: 'English', sub: 'All in English', preview: 'Hey! How was your day? 😊' },
  { code: 'hi', name: 'हिंदी (Hindi)', sub: 'देवनागरी में', preview: 'नमस्ते! आज का दिन कैसा रहा? 😊' },
] as const;

// So characters say "thak gaye ho?" or "thak gayi ho?" the right way — never guessed from a name.
const GENDERS = [
  { code: 'male', label: 'Man', preview: 'Thak gaye ho kya?' },
  { code: 'female', label: 'Woman', preview: 'Thak gayi ho kya?' },
  { code: 'unspecified', label: 'Prefer not to say', preview: 'Thak gaye kya?' },
] as const;
const STEPS = 3;

/**
 * The one onboarding step (owner's decision, 18 Oct 2026), all answers required: the language characters text in
 * (their first messages; then they follow how the person writes), how they address the person (Hinglish/Hindi
 * grammar: "kaise ho" / "kaisi ho") and their age (13+; romance characters are 18+ and shown blurred to younger
 * people). Then Home.
 */
export const LanguageSelectScreen: React.FC = () => {
  const { selectedLanguage, setLanguage, selectedGender, setGender, selectedAge, setAge, completeCurrentStep, isSubmitting } = useOnboardingStore();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const logout = useAuthStore((s) => s.logout);
  const insets = useSafeAreaInsets();
  const tooYoung = selectedAge !== null && selectedAge < MIN_AGE;
  const ready = Boolean(selectedLanguage) && Boolean(selectedGender) && selectedAge !== null;
  // Under 12: a friendly "see you soon" instead of a dead button.
  const [tooYoungScreen, setTooYoungScreen] = useState(false);
  // One question per screen: 0 language, 1 how to address you, 2 age.
  const [page, setPage] = useState(0);
  const pageReady = page === 0 ? Boolean(selectedLanguage) : page === 1 ? Boolean(selectedGender) : selectedAge !== null;

  const step = (by: number) => {
    tapFeedback();
    setAge(Math.min(99, Math.max(MIN_AGE, (selectedAge ?? 18) + by)));
  };

  const handleNext = () => {
    if (!pageReady) return;
    if (page < STEPS - 1) {
      tapFeedback();
      setPage(page + 1);
      return;
    }
    void handleContinue();
  };

  const handleContinue = async () => {
    if (!ready) return;
    tapFeedback('medium');
    if (tooYoung) {
      setTooYoungScreen(true);
      return;
    }
    try {
      await completeCurrentStep('LANGUAGE');
      await bootstrap(); // the profile is now onboarded → the app opens Home
    } catch (err) {
      ToastService.show({ message: (err as Error)?.message || "Couldn't save that — please try again.", type: 'error', duration: 3500 });
    }
  };

  if (tooYoungScreen) {
    return (
      <View style={[styles.root, styles.young, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.youngBody}>
          <Image source={LOGO} style={styles.youngLogo} />
          <Text style={styles.youngTitle}>See you soon!</Text>
          <Text style={styles.youngText}>Loveek is for ages {MIN_AGE} and up. Come back when you turn {MIN_AGE}.</Text>
        </View>
        <Button label="I typed my age wrong" size="lg" fullWidth onPress={() => setTooYoungScreen(false)} />
        <Button label="Sign out" variant="ghost" size="lg" fullWidth onPress={() => void logout()} style={styles.youngSecondary} />
      </View>
    );
  }

  const TITLES = [
    { title: 'Which language should they text in?', sub: 'Their first message uses this. After that, they follow how you write.' },
    { title: 'How should they talk to you?', sub: 'In Hinglish and Hindi the words change, like "gaye" or "gayi".' },
    { title: 'How old are you?', sub: `Loveek is for ${MIN_AGE}+. Some characters are 18+.` },
  ];
  const head = TITLES[page]!;

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
        <View style={styles.topRow}>
          {page > 0 ? (
            <RoundButton icon="chevron-left" label="Back" size={38} onPress={() => setPage(page - 1)} />
          ) : (
            <Image source={LOGO} style={styles.logo} />
          )}
          <Text style={styles.stepCount}>
            {page + 1} of {STEPS}
          </Text>
        </View>
        <StepBars step={page + 1} total={STEPS} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{head.title}</Text>
        <Text style={styles.subtitle}>{head.sub}</Text>

        {page === 0 ? (
          <View style={styles.list}>
            {LANGUAGES.map((l) => (
              <OptionCard
                key={l.code}
                title={l.name}
                subtitle={l.sub}
                preview={selectedLanguage === l.code ? l.preview : undefined}
                selected={selectedLanguage === l.code}
                onPress={() => setLanguage(l.code)}
              />
            ))}
          </View>
        ) : null}

        {page === 1 ? (
          <View style={styles.list}>
            {GENDERS.map((g) => (
              <OptionCard
                key={g.code}
                title={g.label}
                preview={selectedGender === g.code ? g.preview : undefined}
                selected={selectedGender === g.code}
                onPress={() => setGender(g.code)}
              />
            ))}
          </View>
        ) : null}

        {page === 2 ? (
          <View style={[styles.ageRow, tooYoung && styles.ageRowError]}>
            <Pressable onPress={() => step(-1)} style={styles.ageStep} accessibilityLabel="One year less" hitSlop={8}>
              <Text style={styles.ageStepText}>−</Text>
            </Pressable>
            <View style={styles.ageCenter}>
              <TextInput
                style={styles.ageInput}
                value={selectedAge === null ? '' : String(selectedAge)}
                onChangeText={(t) => {
                  const digits = t.replace(/[^0-9]/g, '').slice(0, 2);
                  setAge(digits ? Number(digits) : null);
                }}
                placeholder="--"
                placeholderTextColor={darkThemeColors.textMuted}
                keyboardType="number-pad"
                maxLength={2}
                accessibilityLabel="Your age"
              />
              <Text style={styles.ageUnit}>years</Text>
            </View>
            <Pressable onPress={() => step(1)} style={styles.ageStep} accessibilityLabel="One year more" hitSlop={8}>
              <Text style={styles.ageStepText}>+</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 14 }]}>
        <View style={styles.footerInner}>
          <Button
            label={isSubmitting ? 'Saving…' : page < STEPS - 1 ? 'Continue' : 'Start chatting'}
            size="lg"
            fullWidth
            disabled={!pageReady || isSubmitting}
            isLoading={isSubmitting}
            onPress={handleNext}
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: darkThemeColors.background },
  topBar: { paddingHorizontal: 22, width: '100%', maxWidth: 480, alignSelf: 'center', gap: 14 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 38 },
  stepCount: { ...typography.footnote, color: darkThemeColors.textMuted, fontWeight: '600' },
  logo: { width: 32, height: 32, borderRadius: 16 },
  content: { paddingHorizontal: 22, paddingTop: 28, paddingBottom: 24, width: '100%', maxWidth: 480, alignSelf: 'center' },
  title: { ...typography.display, color: darkThemeColors.textPrimary },
  subtitle: { ...typography.body, color: darkThemeColors.textSecondary, marginTop: 8 },
  list: { gap: 10, marginTop: 26 },

  ageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: darkThemeColors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: darkThemeColors.border,
    padding: 8,
    marginTop: 26,
  },
  ageRowError: { borderColor: darkThemeColors.danger },
  ageStep: { width: 52, height: 52, borderRadius: 26, backgroundColor: darkThemeColors.surfaceHover, alignItems: 'center', justifyContent: 'center' },
  ageStepText: { color: darkThemeColors.textPrimary, fontSize: 26, fontWeight: '500', marginTop: -2 },
  ageCenter: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 6 },
  ageInput: { color: darkThemeColors.textPrimary, fontSize: 40, fontWeight: '800', minWidth: 56, textAlign: 'center', padding: 0 },
  ageUnit: { color: darkThemeColors.textSecondary, fontSize: 15, fontWeight: '600' },

  young: { paddingHorizontal: 22, justifyContent: 'space-between' },
  youngBody: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  youngLogo: { width: 72, height: 72, borderRadius: 36, marginBottom: 20 },
  youngTitle: { ...typography.display, color: darkThemeColors.textPrimary, textAlign: 'center' },
  youngText: { ...typography.body, color: darkThemeColors.textSecondary, textAlign: 'center', marginTop: 10 },
  youngSecondary: { marginTop: 8 },

  footer: { paddingHorizontal: 22, paddingTop: 12, backgroundColor: darkThemeColors.background },
  footerInner: { width: '100%', maxWidth: 480, alignSelf: 'center' },
});
