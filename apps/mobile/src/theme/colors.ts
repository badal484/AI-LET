import { palette } from '@ai-companion/ui-tokens';

/**
 * Loveek "Noir". Pure black, white for actions (anything filled with `accent` takes `accentText`, which is black),
 * greys for everything else. Colour only where it carries meaning: online, coins, danger.
 */
export const darkThemeColors = {
  background: palette.black,
  backgroundSecondary: palette.neutral925,
  surface: palette.neutral900,
  surfaceElevated: palette.neutral850,
  surfaceSubtle: palette.neutral850,
  surfaceHover: palette.neutral800,
  surfaceGlass: 'rgba(28, 28, 30, 0.92)',
  border: 'rgba(255, 255, 255, 0.10)',
  borderSubtle: 'rgba(255, 255, 255, 0.07)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',
  borderGlass: palette.glassBorder,

  textPrimary: palette.neutral0,
  textSecondary: palette.neutral300,
  textMuted: palette.neutral500,
  textDisabled: palette.neutral600,

  /** The action colour (buttons, selection, links). White in Noir. */
  accent: palette.neutral0,
  accentHover: palette.neutral200,
  /** A quiet tint for selected-but-not-filled things (chips, option cards). */
  accentMuted: 'rgba(255, 255, 255, 0.12)',
  /** Text/icons on top of `accent`. */
  accentText: palette.black,

  /** The user's own chat bubble. */
  bubbleUser: palette.neutral0,
  bubbleUserText: palette.black,
  /** The character's bubble. */
  bubbleThem: '#1E1E1E',
  bubbleThemText: palette.neutral0,

  online: palette.online,
  success: palette.success,
  successBg: 'rgba(61, 214, 140, 0.14)',
  warning: palette.warning,
  warningBg: 'rgba(245, 184, 61, 0.14)',
  danger: palette.error,
  dangerBg: 'rgba(255, 90, 95, 0.14)',
  info: palette.info,
  infoBg: 'rgba(140, 184, 255, 0.14)',

  gold: palette.gold,
  goldBg: 'rgba(245, 184, 61, 0.16)',
  verified: palette.neutral0,
  verifiedBg: 'rgba(255, 255, 255, 0.12)',
  partner: palette.neutral0,
  partnerBg: 'rgba(255, 255, 255, 0.12)',
  voiceActive: palette.online,
  voiceActiveBg: 'rgba(61, 214, 140, 0.16)',
  speaking: palette.neutral0,
  userSpeaking: palette.online,
  overlay: 'rgba(0, 0, 0, 0.72)',
  scrim: 'rgba(0, 0, 0, 0.55)',
};

/** Premium surfaces: a soft white→grey sheen instead of a coloured gradient. */
export const premiumGradient: string[] = ['#FFFFFF', '#CFCFCF'];

export const lightThemeColors: ThemeColors = darkThemeColors;

export type ThemeColors = typeof darkThemeColors;
export { palette };
