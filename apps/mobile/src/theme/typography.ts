import { TextStyle } from 'react-native';

/**
 * Six text styles (Roboto, the system font — Devanagari falls back to Noto cleanly).
 * Older names below are aliases of these six so every screen lands on the same scale.
 */
const display: TextStyle = { fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.6 };
const title: TextStyle = { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 };
const headline: TextStyle = { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 };
const body: TextStyle = { fontSize: 15, lineHeight: 22, fontWeight: '400' };
const footnote: TextStyle = { fontSize: 13, lineHeight: 18, fontWeight: '400' };
const caption: TextStyle = { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' };

export const typography: Record<string, TextStyle> = {
  display,
  title,
  headline,
  body,
  footnote,
  caption,

  // Aliases (older names)
  displayLarge: display,
  displayMedium: { ...display, fontSize: 26, lineHeight: 32 },
  displaySmall: title,
  h1: { ...display, fontSize: 26, lineHeight: 32 },
  h2: title,
  h3: headline,
  headlineLarge: { ...title, fontSize: 20, lineHeight: 26 },
  headlineMedium: headline,
  headlineSmall: { ...headline, fontSize: 15, lineHeight: 20 },
  titleLarge: { ...title, fontSize: 20, lineHeight: 26 },
  titleMedium: { ...headline, fontSize: 16 },
  titleSmall: { ...headline, fontSize: 14, lineHeight: 20 },
  subtitle1: { ...headline, fontSize: 15, lineHeight: 20 },
  subtitle2: { ...footnote, fontWeight: '500' },
  bodyLarge: { ...body, fontSize: 16, lineHeight: 24 },
  bodyMedium: { ...body, fontSize: 14, lineHeight: 20 },
  bodySmall: footnote,
  body1: body,
  body2: footnote,
  labelLarge: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  labelMedium: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  labelSmall: { fontSize: 11, lineHeight: 14, fontWeight: '600' },
  button: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  overline: caption,
};

export const MAX_FONT_SIZE_MULTIPLIER = 1.35;
