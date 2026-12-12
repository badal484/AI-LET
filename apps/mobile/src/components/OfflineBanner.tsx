import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { checkNow, useConnectivity } from '../services/network/connectivity.js';
import { darkThemeColors as C } from '../theme/index.js';
import { Button } from './common/Button.js';
import { Icon } from './common/Icon.js';

/**
 * A small pill at the top of every screen while the server can't be reached ("No internet · Retry"), and a short
 * "Back online" when it returns. What's already on screen stays; lists refresh by themselves once we're back.
 */
export const OfflineBanner: React.FC = () => {
  const insets = useSafeAreaInsets();
  const online = useConnectivity((s) => s.online);
  const backOnlineAt = useConnectivity((s) => s.backOnlineAt);
  const [showBack, setShowBack] = useState(false);
  const [checking, setChecking] = useState(false);
  const y = useRef(new Animated.Value(0)).current;
  const visible = !online || showBack;

  useEffect(() => {
    if (!backOnlineAt) return;
    setShowBack(true);
    const t = setTimeout(() => setShowBack(false), 2200);
    return () => clearTimeout(t);
  }, [backOnlineAt]);

  useEffect(() => {
    Animated.timing(y, { toValue: visible ? 1 : 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [visible, y]);

  const retry = async () => {
    setChecking(true);
    await checkNow();
    setChecking(false);
  };

  return (
    <Animated.View
      pointerEvents={visible ? 'box-none' : 'none'}
      style={[
        styles.wrap,
        { top: insets.top + 6, opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] },
      ]}
    >
      <View style={styles.pill} accessibilityLiveRegion="polite" accessibilityRole="alert">
        <View style={[styles.dot, { backgroundColor: online ? C.online : C.danger }]} />
        <Text style={styles.text} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {online ? 'Back online' : 'No internet connection'}
        </Text>
        {!online ? (
          <Pressable onPress={retry} hitSlop={10} disabled={checking} style={styles.retry} accessibilityRole="button" accessibilityLabel="Try to reconnect">
            {checking ? <ActivityIndicator size="small" color={C.textPrimary} /> : <Text style={styles.retryText} maxFontSizeMultiplier={1.3}>Retry</Text>}
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
};

/** First start on this phone with no connection: we can't show the account yet. */
export const OfflineStartScreen: React.FC<{ onRetry: () => void }> = ({ onRetry }) => {
  const [busy, setBusy] = useState(false);
  return (
    <View style={styles.start}>
      <View style={styles.startIcon}>
        <Icon name="wifi-off" size={28} color={C.textPrimary} />
      </View>
      <Text style={styles.startTitle}>Can't connect</Text>
      <Text style={styles.startText}>Check your mobile data or Wi-Fi. You're still signed in — we'll pick up where you left off.</Text>
      <Button
        label="Try again"
        variant="primary"
        size="lg"
        isLoading={busy}
        onPress={async () => {
          setBusy(true);
          await checkNow();
          onRetry();
          setTimeout(() => setBusy(false), 600);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 900, elevation: 900 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '92%',
    minHeight: 38,
    paddingLeft: 14,
    paddingRight: 6,
    borderRadius: 999,
    backgroundColor: C.surfaceElevated,
    borderWidth: 1,
    borderColor: C.border,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { color: C.textPrimary, fontSize: 13.5, fontWeight: '600', flexShrink: 1, paddingRight: 8 },
  retry: { minWidth: 58, height: 28, paddingHorizontal: 12, borderRadius: 999, backgroundColor: C.surfaceHover, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: C.textPrimary, fontSize: 13, fontWeight: '700' },
  start: { flex: 1, backgroundColor: C.background, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  startIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.surfaceElevated, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  startTitle: { color: C.textPrimary, fontSize: 22, fontWeight: '800' },
  startText: { color: C.textSecondary, fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 320, marginBottom: 12 },
});
