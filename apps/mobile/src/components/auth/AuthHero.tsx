import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { ChatBackdrop } from '../chat/ChatBackdrop.js';
import { useReduceMotion } from '../../utils/motion.js';

import { darkThemeColors } from '../../theme/index.js';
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

  return (
    <View style={styles.wrap}>
      <ChatBackdrop />
      <Animated.View
        style={{
          alignItems: 'center',
          opacity: enter,
          transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
        }}
      >
        <View style={styles.logoGlow}>
          <Image source={LOGO} style={styles.logo} accessibilityIgnoresInvertColors />
        </View>
        <Text style={styles.wordmark}>Loveek</Text>

        <View style={styles.facesRow} accessibilityLabel={`${total} people to talk to`}>
          {LOCAL_FACES.map((src, i) => (
            <Image key={i} source={src} fadeDuration={0} style={[styles.face, { marginLeft: i === 0 ? 0 : -12, zIndex: 10 - i }]} />
          ))}
          <Text style={styles.facesText}>{total}+ people who remember you</Text>
        </View>

        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { paddingTop: 36, paddingBottom: 8 },
  logoGlow: {
    width: 76,
    height: 76,
    borderRadius: 38,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.55,
    shadowRadius: 22,
    elevation: 14,
  },
  logo: { width: 76, height: 76, borderRadius: 38 },
  wordmark: { color: darkThemeColors.textPrimary, fontSize: 30, fontWeight: '900', letterSpacing: -0.5, marginTop: 12 },
  facesRow: { flexDirection: 'row', alignItems: 'center', marginTop: 18, paddingHorizontal: 8 },
  face: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: darkThemeColors.border },
  facesText: { color: darkThemeColors.textSecondary, fontSize: 13, fontWeight: '600', marginLeft: 10, flexShrink: 1 },
  title: { color: darkThemeColors.textPrimary, fontSize: 24, fontWeight: '800', marginTop: 26, textAlign: 'center' },
  subtitle: { color: darkThemeColors.textSecondary, fontSize: 14.5, lineHeight: 21, marginTop: 6, textAlign: 'center', paddingHorizontal: 12 },
});
