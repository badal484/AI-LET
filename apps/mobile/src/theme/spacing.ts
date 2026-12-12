import { spacing as baseSpacing } from '@ai-companion/ui-tokens';

export const spacing = baseSpacing;

/** Page-level layout: screen edge, gap between sections, the floating tab bar. */
export const layout = {
  gutter: 16,
  section: 28,
  cardPadding: 16,
  tabBarHeight: 60,
  tabBarInset: 14,
  /** Bottom padding a tab screen needs so its last row clears the floating tab bar. */
  tabBarClearance: 96,
} as const;
