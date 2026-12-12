/**
 * Loveek "Noir": pure black, white for every action, greys for everything else. Colour is kept only where it
 * means something: online (green), coins (gold), danger (red). Character photos carry the colour.
 */
export const palette = {
  black: '#000000',
  neutral950: '#000000',
  neutral925: '#0A0A0A',
  neutral900: '#121212',
  neutral850: '#1A1A1A',
  neutral800: '#232323',
  neutral700: '#2E2E2E',
  neutral600: '#4A4A4A',
  neutral500: '#6E6E6E',
  neutral400: '#8C8C8C',
  neutral300: '#A8A8A8',
  neutral200: '#D4D4D4',
  neutral100: '#F2F2F2',
  neutral0: '#FFFFFF',

  // Kept for older imports: in Noir the "accent" is white.
  accentPrimary: '#FFFFFF',
  accentPrimaryLight: '#FFFFFF',
  accentPrimaryDark: '#D4D4D4',
  accentSecondary: '#D4D4D4',
  accentTertiary: '#A8A8A8',

  online: '#3DD68C',
  gold: '#F5B83D',
  success: '#3DD68C',
  warning: '#F5B83D',
  error: '#FF5A5F',
  info: '#8CB8FF',

  glassLight: 'rgba(255, 255, 255, 0.06)',
  glassMedium: 'rgba(255, 255, 255, 0.10)',
  glassBorder: 'rgba(255, 255, 255, 0.14)',
  glassDark: 'rgba(0, 0, 0, 0.72)',
};

export const colors = {
  background: palette.black,
  backgroundSecondary: palette.neutral925,
  surface: palette.neutral900,
  surfaceElevated: palette.neutral850,
  surfaceHover: palette.neutral800,
  surfaceGlass: palette.glassMedium,
  border: 'rgba(255, 255, 255, 0.10)',
  borderSubtle: 'rgba(255, 255, 255, 0.07)',
  borderGlass: palette.glassBorder,

  textPrimary: palette.neutral0,
  textSecondary: palette.neutral300,
  textMuted: palette.neutral500,
  textDisabled: palette.neutral600,

  accent: palette.neutral0,
  accentHover: palette.neutral200,
  accentText: palette.black,

  success: palette.success,
  warning: palette.warning,
  danger: palette.error,
  info: palette.info,
};

export const typography = {
  fontFamily: {
    sans: 'Inter, system-ui, -apple-system, sans-serif',
    display: 'Outfit, system-ui, -apple-system, sans-serif',
    mono: 'JetBrains Mono, monospace',
  },
  fontSize: {
    displayLarge: 32,
    displayMedium: 26,
    headlineLarge: 20,
    headlineMedium: 17,
    headlineSmall: 15,
    bodyLarge: 16,
    bodyMedium: 14,
    bodySmall: 12,
    labelLarge: 14,
    labelMedium: 12,
    caption: 11,
  },
  lineHeight: {
    displayLarge: 38,
    displayMedium: 32,
    headlineLarge: 26,
    headlineMedium: 22,
    headlineSmall: 20,
    bodyLarge: 24,
    bodyMedium: 20,
    bodySmall: 16,
    labelLarge: 18,
    labelMedium: 16,
    caption: 14,
  },
  fontWeight: {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
} as const;

export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

export const radius = {
  none: 0,
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  xxl: 28,
  full: 9999,
} as const;

export const shadows = {
  none: 'none',
  subtle: '0 2px 4px rgba(0, 0, 0, 0.15)',
  medium: '0 4px 8px rgba(0, 0, 0, 0.25)',
  glass: '0 8px 16px rgba(0, 0, 0, 0.35)',
} as const;

export const zIndex = {
  deep: -1,
  base: 0,
  raised: 10,
  dropdown: 100,
  sticky: 200,
  sheet: 500,
  modal: 1000,
  toast: 2000,
} as const;

export const motion = {
  duration: {
    instant: 50,
    fast: 150,
    normal: 250,
    slow: 400,
  },
  easing: {
    standard: 'cubic-bezier(0.4, 0.0, 0.2, 1)',
    decelerate: 'cubic-bezier(0.0, 0.0, 0.2, 1)',
    accelerate: 'cubic-bezier(0.4, 0.0, 1, 1)',
  },
} as const;
