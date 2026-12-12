import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text } from 'react-native';
import { useReduceMotion } from '../utils/motion.js';
import { darkThemeColors as C } from '../theme/index.js';

const LOGO = require('../assets/brand/logo.png');
// The same faces sign-in shows; they ship in the app, so they're on screen on the first frame.
const FACES = [
  require('../assets/faces/face1.jpg'),
  require('../assets/faces/face2.jpg'),
  require('../assets/faces/face3.jpg'),
  require('../assets/faces/face4.jpg'),
  require('../assets/faces/face5.jpg'),
];
/** Shown at least this long so the faces get their moment, never a flicker. */
const MIN_MS = 2300;

const LOGO_SIZE = 112; // the native launch screen's logo size, so the hand-over doesn't jump
const FACE = 64;
const RADIUS = 128;

/**
 * The opening: picks up from Android's launch screen (black, logo in the exact centre). The people you can talk
 * to appear one by one in a ring around the logo and drift slowly while the app signs in; "Loveek" settles in
 * below. Then the faces fold into the logo, it gives one heartbeat, and the first screen fades up.
 * With "reduce motion" everything is simply shown and fades out.
 */
export const AnimatedSplash: React.FC<{ ready: boolean; onDone: () => void }> = ({ ready, onDone }) => {
  const reduceMotion = useReduceMotion();
  const started = useRef(Date.now()).current;
  const faces = useRef(FACES.map(() => new Animated.Value(0))).current;
  const word = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const gather = useRef(new Animated.Value(0)).current; // 1 = faces folded into the logo
  const beat = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const [leaving, setLeaving] = useState(false);
  // Until the logo has decoded, stay see-through: Android's launch window (same logo, same spot) shows instead,
  // so there's never a blank frame at the hand-over.
  const [logoReady, setLogoReady] = useState(false);

  // Entrance.
  useEffect(() => {
    if (reduceMotion) {
      faces.forEach((f) => f.setValue(1));
      word.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.stagger(
        130,
        faces.map((f) => Animated.spring(f, { toValue: 1, useNativeDriver: true, speed: 9, bounciness: 8 })),
      ),
      Animated.timing(word, { toValue: 1, duration: 600, delay: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 24000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, faces, word, spin]);

  // Exit once the app knows where to go and the minimum time has passed.
  useEffect(() => {
    if (!ready || leaving) return;
    const wait = reduceMotion ? 0 : Math.max(0, MIN_MS - (Date.now() - started));
    const t = setTimeout(() => {
      setLeaving(true);
      const end = Animated.timing(fade, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true });
      const seq = reduceMotion
        ? end
        : Animated.sequence([
            Animated.parallel([
              Animated.timing(gather, { toValue: 1, duration: 420, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
              Animated.timing(word, { toValue: 0, duration: 220, useNativeDriver: true }),
            ]),
            Animated.timing(beat, { toValue: 1, duration: 300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
            end,
          ]);
      seq.start(() => onDone());
    }, wait);
    return () => clearTimeout(t);
  }, [ready, leaving, started, gather, beat, fade, word, reduceMotion, onDone]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const unrotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-360deg'] });
  const spread = gather.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  return (
    <Animated.View
      pointerEvents={leaving ? 'none' : 'auto'}
      style={[styles.root, logoReady && styles.rootSolid, { opacity: fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
      accessibilityLabel="Loveek is starting"
    >
      {/* The ring of faces, centred on the logo. */}
      <Animated.View style={[styles.ring, { transform: [{ rotate }] }]} pointerEvents="none">
        {FACES.map((src, i) => {
          const angle = (i / FACES.length) * Math.PI * 2 - Math.PI / 2;
          const x = Math.cos(angle) * RADIUS;
          const y = Math.sin(angle) * RADIUS;
          const f = faces[i]!;
          return (
            <Animated.Image
              key={i}
              source={src}
              fadeDuration={0}
              style={[
                styles.face,
                {
                  opacity: Animated.multiply(f.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), spread),
                  transform: [
                    { translateX: Animated.multiply(spread, x) },
                    { translateY: Animated.multiply(spread, y) },
                    { rotate: unrotate },
                    { scale: Animated.multiply(f.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }), gather.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] })) },
                  ],
                },
              ]}
            />
          );
        })}
      </Animated.View>

      <Animated.Image
        source={LOGO}
        fadeDuration={0}
        onLoad={() => setLogoReady(true)}
        style={[
          styles.logo,
          { transform: [{ scale: beat.interpolate({ inputRange: [0, 0.35, 0.7, 1], outputRange: [1, 1.12, 0.96, 1] }) }] },
        ]}
        accessibilityIgnoresInvertColors
      />

      <Animated.View
        style={[styles.below, { opacity: word, transform: [{ translateY: word.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}
        pointerEvents="none"
      >
        <Text style={styles.word}>Loveek</Text>
        <Text style={styles.tagline}>Someone's waiting to talk</Text>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  rootSolid: { backgroundColor: C.background },
  root: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 1000, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: FACE, height: FACE, top: '50%', left: '50%', marginTop: -FACE / 2, marginLeft: -FACE / 2 },
  face: {
    position: 'absolute',
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    borderWidth: 2,
    borderColor: C.background,
    backgroundColor: C.surfaceElevated,
  },
  logo: { width: LOGO_SIZE, height: LOGO_SIZE, borderRadius: LOGO_SIZE / 2 },
  // Below the ring, so the logo stays at the exact centre where the launch screen put it.
  below: { position: 'absolute', top: '50%', left: 0, right: 0, marginTop: RADIUS + FACE / 2 + 36, alignItems: 'center' },
  word: { color: C.textPrimary, fontSize: 34, fontWeight: '800', letterSpacing: -0.8 },
  tagline: { color: C.textSecondary, fontSize: 14, marginTop: 6, letterSpacing: 0.2 },
});
