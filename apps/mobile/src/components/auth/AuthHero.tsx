import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BottomFade } from '../common/BottomFade.js';
import { useReduceMotion } from '../../utils/motion.js';

import { darkThemeColors, typography } from '../../theme/index.js';
const LOGO = require('../../assets/brand/logo.png');
/** Small copies of five faces, inside the app: the sign-in screen shows them instantly, even with no network. */
const LOCAL_FACES = [
  require('../../assets/faces/face1.jpg'),
  require('../../assets/faces/face2.jpg'),
  require('../../assets/faces/face3.jpg'),
  require('../../assets/faces/face4.jpg'),
  require('../../assets/faces/face5.jpg'),
];

/**
 * The top of sign-in / sign-up: the logo, what Loveek is, and a row of real character faces — the first thing a
 * new user sees should be the people they can talk to, not an empty form. Fades in; nothing moves when the phone
 * asks for reduced motion. The faces ship inside the app, so they show at once — no server wait on a cold start.
 */
export const AuthHero: React.FC<{ title: string; subtitle: string }> = ({ title, subtitle }) => {
  const reduceMotion = useReduceMotion();
  const total = 32;
  const enter = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    Animated.spring(enter, { toValue: 1, useNativeDriver: true, speed: 9, bounciness: 6 }).start();
  }, [enter, reduceMotion]);
  const { width } = useWindowDimensions();
  const tile = Math.floor((Math.min(width, 440) - 24 * 2 - 8 * 2) / 3);

  return (
    <View style={styles.wrap}>
      {/* The people you can talk to: a staggered photo wall that fades into the page. */}
      <View style={styles.wall} accessibilityLabel={`${total} people to talk to`}>
        {[0, 1, 2].map((col) => (
          <View key={col} style={[styles.col, { marginTop: col === 1 ? 0 : 28 }]}>
            {[0, 1].map((row) => {
              const src = LOCAL_FACES[(col * 2 + row) % LOCAL_FACES.length];
              return <Image key={row} source={src} fadeDuration={0} style={[styles.face, { width: tile, height: Math.round(tile * 1.3) }]} />;
            })}
          </View>
        ))}
        <BottomFade height={140} />
      </View>
      <Animated.View
        style={{
          opacity: enter,
          transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
        }}
      >
        <View style={styles.brandRow}>
          <Image source={LOGO} style={styles.logo} accessibilityIgnoresInvertColors />
          <Text style={styles.wordmark}>Loveek</Text>
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        <Text style={styles.count}>{total}+ characters · they remember you</Text>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { paddingTop: 8 },
  wall: { flexDirection: 'row', gap: 8, height: 340, overflow: 'hidden', justifyContent: 'center' },
  col: { gap: 8 },
  face: { borderRadius: 18, backgroundColor: darkThemeColors.surface },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  logo: { width: 32, height: 32, borderRadius: 16 },
  wordmark: { color: darkThemeColors.textPrimary, fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  title: { ...typography.display, color: darkThemeColors.textPrimary, marginTop: 18 },
  subtitle: { ...typography.body, color: darkThemeColors.textSecondary, marginTop: 8 },
  count: { ...typography.caption, color: darkThemeColors.textMuted, marginTop: 16 },
});
