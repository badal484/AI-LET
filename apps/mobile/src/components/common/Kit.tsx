import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { darkThemeColors as C, layout, radius, typography } from '../../theme/index.js';
import { Icon, type IconName } from './Icon.js';
import { tapFeedback } from '../../utils/motion.js';

/**
 * Loveek's building blocks: every screen is assembled from these, so spacing, type and states stay identical.
 * Headers, chips, grouped lists with rows, option cards, toggles, progress bars, stat tiles and the coin pill.
 */

// ---------------------------------------------------------------- headers

/** A page header: big title on tab screens; back button + title on pushed screens. Actions sit on the right. */
export const ScreenHeader: React.FC<{
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
  large?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ title, subtitle, onBack, right, large = !onBack, style }) => (
  <View style={[styles.header, style]}>
    {onBack ? <RoundButton icon="chevron-left" onPress={onBack} label="Back" /> : null}
    <View style={styles.headerText}>
      {subtitle && large ? <Text style={styles.headerKicker}>{subtitle}</Text> : null}
      {title ? (
        <Text style={large ? styles.headerTitleLarge : styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
      ) : null}
      {subtitle && !large ? <Text style={styles.headerSub} numberOfLines={1}>{subtitle}</Text> : null}
    </View>
    {right ? <View style={styles.headerRight}>{right}</View> : null}
  </View>
);

/** A 40-pt round icon button on a surface (back, search, menu, favourite). `onImage` is for use over photos. */
export const RoundButton: React.FC<{
  icon: IconName;
  onPress?: () => void;
  label: string;
  onImage?: boolean;
  active?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ icon, onPress, label, onImage, active, size = 40, style }) => (
  <Pressable
    onPress={onPress}
    hitSlop={6}
    accessibilityRole="button"
    accessibilityLabel={label}
    style={({ pressed }) => [
      styles.round,
      { width: size, height: size, borderRadius: size / 2 },
      onImage && styles.roundOnImage,
      active && styles.roundActive,
      pressed && styles.pressed,
      style,
    ]}
  >
    <Icon name={icon} size={Math.round(size * 0.45)} color={active ? C.accentText : C.textPrimary} />
  </Pressable>
);

// ---------------------------------------------------------------- chips

export const Chip: React.FC<{
  label: string;
  selected?: boolean;
  onPress?: () => void;
  leading?: React.ReactNode;
  onLayout?: React.ComponentProps<typeof View>['onLayout'];
  style?: StyleProp<ViewStyle>;
}> = ({ label, selected, onPress, leading, onLayout, style }) => (
  <Pressable
    onPress={() => {
      tapFeedback();
      onPress?.();
    }}
    onLayout={onLayout}
    accessibilityRole="button"
    accessibilityState={{ selected: !!selected }}
    style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && styles.pressed, style]}
  >
    {leading}
    <Text style={[styles.chipText, selected && styles.chipTextOn]} numberOfLines={1}>
      {label}
    </Text>
  </Pressable>
);

/** A row of chips that scrolls sideways, padded to the screen edge. */
export const ChipRow: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  ref?: React.Ref<React.ComponentRef<typeof ScrollView>>;
}> = ({ children, style, ref }) => (
  <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} style={style} contentContainerStyle={styles.chipRow}>
    {children}
  </ScrollView>
);

// ---------------------------------------------------------------- lists

export const SectionLabel: React.FC<{ children: string; style?: StyleProp<ViewStyle> }> = ({ children, style }) => (
  <View style={[styles.sectionLabelWrap, style]}>
    <Text style={styles.sectionLabel}>{children}</Text>
  </View>
);

/** Rows grouped in one rounded card with hairlines between them. */
export const ListGroup: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle> }> = ({ children, style }) => {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.group, style]}>
      {items.map((child, i) => (
        <View key={i} style={i > 0 ? styles.groupDivider : undefined}>
          {child}
        </View>
      ))}
    </View>
  );
};

export interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  /** Right side: a chevron (navigates), a switch, a tick (selected), or nothing. */
  accessory?: 'chevron' | 'switch' | 'check' | 'radio' | 'none';
  value?: string;
  selected?: boolean;
  switchValue?: boolean;
  onSwitch?: (v: boolean) => void;
  onPress?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  leading?: React.ReactNode;
}

export const ListRow: React.FC<ListRowProps> = ({
  title,
  subtitle,
  icon,
  accessory = 'chevron',
  value,
  selected,
  switchValue,
  onSwitch,
  onPress,
  destructive,
  disabled,
  leading,
}) => {
  const press = accessory === 'switch' ? () => onSwitch?.(!switchValue) : onPress;
  return (
    <Pressable
      onPress={press}
      disabled={disabled || !press}
      accessibilityRole={accessory === 'switch' ? 'switch' : accessory === 'radio' || accessory === 'check' ? 'radio' : 'button'}
      accessibilityState={{ checked: accessory === 'switch' ? !!switchValue : selected, disabled }}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      style={({ pressed }) => [styles.row, pressed && press && styles.rowPressed, disabled && styles.disabled]}
    >
      {leading}
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} size={17} color={destructive ? C.danger : C.textPrimary} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, destructive && { color: C.danger }]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.rowSub} numberOfLines={3}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue} numberOfLines={1}>{value}</Text> : null}
      {accessory === 'chevron' ? <Icon name="chevron-right" size={18} color={C.textMuted} /> : null}
      {accessory === 'switch' ? <Toggle value={!!switchValue} onValueChange={(v) => onSwitch?.(v)} /> : null}
      {accessory === 'check' && selected ? <Icon name="check" size={18} color={C.textPrimary} /> : null}
      {accessory === 'radio' ? <Radio selected={!!selected} /> : null}
    </Pressable>
  );
};

// ---------------------------------------------------------------- controls

export const Toggle: React.FC<{ value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean }> = ({
  value,
  onValueChange,
  disabled,
}) => (
  <Switch
    value={value}
    onValueChange={onValueChange}
    disabled={disabled}
    trackColor={{ false: C.surfaceHover, true: C.accent }}
    thumbColor={value ? C.accentText : C.textMuted}
    ios_backgroundColor={C.surfaceHover}
  />
);

export const Radio: React.FC<{ selected: boolean }> = ({ selected }) => (
  <View style={[styles.radio, selected && styles.radioOn]}>
    {selected ? <Icon name="check" size={13} color={C.accentText} /> : null}
  </View>
);

/**
 * A big selectable card (onboarding, preferences): title, a line under it, and optionally a sample message
 * so you see what the choice means before you pick it.
 */
export const OptionCard: React.FC<{
  title: string;
  subtitle?: string;
  preview?: string;
  selected: boolean;
  onPress: () => void;
  leading?: React.ReactNode;
  multi?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ title, subtitle, preview, selected, onPress, leading, multi, style }) => (
  <Pressable
    onPress={() => {
      tapFeedback();
      onPress();
    }}
    accessibilityRole={multi ? 'checkbox' : 'radio'}
    accessibilityState={{ checked: selected }}
    accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
    style={({ pressed }) => [styles.option, selected && styles.optionOn, pressed && styles.pressed, style]}
  >
    <View style={styles.optionHead}>
      {leading}
      <View style={{ flex: 1 }}>
        <Text style={styles.optionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.optionSub}>{subtitle}</Text> : null}
      </View>
      <Radio selected={selected} />
    </View>
    {preview ? (
      <View style={styles.previewBubble}>
        <Text style={styles.previewText}>{preview}</Text>
      </View>
    ) : null}
  </Pressable>
);

export const ProgressBar: React.FC<{ value: number; height?: number; style?: StyleProp<ViewStyle> }> = ({
  value,
  height = 4,
  style,
}) => (
  <View style={[styles.track, { height, borderRadius: height / 2 }, style]}>
    <View style={[styles.fill, { width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, borderRadius: height / 2 }]} />
  </View>
);

/** Steps at the top of onboarding: one bar per step, filled up to the current one. */
export const StepBars: React.FC<{ step: number; total: number }> = ({ step, total }) => (
  <View style={styles.steps} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: total, now: step }}>
    {Array.from({ length: total }, (_, i) => (
      <View key={i} style={[styles.step, i < step && styles.stepOn]} />
    ))}
  </View>
);

export const StatTile: React.FC<{
  value: string;
  label: string;
  onPress?: () => void;
  gold?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ value, label, onPress, gold, style }) => (
  <Pressable
    onPress={onPress}
    disabled={!onPress}
    accessibilityRole={onPress ? 'button' : undefined}
    accessibilityLabel={`${value} ${label}`}
    style={({ pressed }) => [styles.stat, pressed && onPress && styles.pressed, style]}
  >
    <Text style={[styles.statValue, gold && { color: C.gold }]} numberOfLines={1} adjustsFontSizeToFit>
      {value}
    </Text>
    <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
  </Pressable>
);

/** The coin balance: a gold dot, the number, and a plus. Opens the coin store. */
export const CoinPill: React.FC<{ coins: number; onPress: () => void }> = ({ coins, onPress }) => (
  <Pressable
    onPress={onPress}
    hitSlop={6}
    accessibilityRole="button"
    accessibilityLabel={`${coins} coins, get more`}
    style={({ pressed }) => [styles.coinPill, pressed && styles.pressed]}
  >
    <View style={styles.coinDot} />
    <Text style={styles.coinText}>{coins.toLocaleString('en-IN')}</Text>
    <Icon name="plus" size={13} color={C.textSecondary} />
  </Pressable>
);

/** Green "online" dot. */
export const OnlineDot: React.FC<{ size?: number; ring?: string; style?: StyleProp<ViewStyle> }> = ({ size = 8, ring, style }) => (
  <View
    style={[
      { width: size, height: size, borderRadius: size / 2, backgroundColor: C.online },
      ring ? { borderWidth: 2, borderColor: ring, width: size + 4, height: size + 4, borderRadius: (size + 4) / 2 } : null,
      style,
    ]}
  />
);

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: layout.gutter,
    paddingTop: 8,
    paddingBottom: 12,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  headerText: { flex: 1, minWidth: 0 },
  headerKicker: { ...typography.footnote, color: C.textSecondary },
  headerTitleLarge: { ...typography.display, fontSize: 28, lineHeight: 34, color: C.textPrimary },
  headerTitle: { ...typography.headline, fontSize: 18, color: C.textPrimary },
  headerSub: { ...typography.footnote, color: C.textSecondary, marginTop: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  round: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  roundOnImage: { backgroundColor: 'rgba(0,0,0,0.45)', borderColor: 'rgba(255,255,255,0.14)' },
  roundActive: { backgroundColor: C.accent, borderColor: C.accent },

  chipRow: { paddingHorizontal: layout.gutter, gap: 8, alignItems: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: 'transparent',
  },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipText: { fontSize: 14, fontWeight: '600', color: C.textSecondary },
  chipTextOn: { color: C.accentText },

  sectionLabelWrap: { paddingHorizontal: 4, marginTop: 20, marginBottom: 8 },
  sectionLabel: { ...typography.caption, color: C.textMuted },
  group: {
    backgroundColor: C.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    overflow: 'hidden',
  },
  groupDivider: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: C.borderSubtle },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13, minHeight: 56 },
  rowPressed: { backgroundColor: C.surfaceElevated },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: C.surfaceHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: C.textPrimary },
  rowSub: { ...typography.footnote, color: C.textSecondary, marginTop: 2 },
  rowValue: { ...typography.footnote, color: C.textSecondary, maxWidth: 140 },

  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: C.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { backgroundColor: C.accent, borderColor: C.accent },

  option: {
    backgroundColor: C.surface,
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderColor: C.border,
    padding: 16,
    marginBottom: 10,
  },
  optionOn: { borderColor: C.accent, backgroundColor: C.accentMuted },
  optionHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  optionTitle: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: C.textPrimary },
  optionSub: { ...typography.footnote, color: C.textSecondary, marginTop: 2 },
  previewBubble: {
    alignSelf: 'flex-start',
    marginTop: 10,
    backgroundColor: C.bubbleThem,
    borderRadius: 16,
    borderBottomLeftRadius: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: '92%',
  },
  previewText: { fontSize: 14, lineHeight: 19, color: C.textPrimary },

  track: { backgroundColor: C.surfaceHover, overflow: 'hidden', width: '100%' },
  fill: { height: '100%', backgroundColor: C.accent },
  steps: { flexDirection: 'row', gap: 6, paddingHorizontal: layout.gutter, paddingVertical: 8 },
  step: { flex: 1, height: 4, borderRadius: 2, backgroundColor: C.surfaceHover },
  stepOn: { backgroundColor: C.accent },

  stat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: C.surfaceElevated,
  },
  statValue: { fontSize: 17, lineHeight: 22, fontWeight: '800', color: C.textPrimary },
  statLabel: { fontSize: 11.5, color: C.textSecondary, marginTop: 1 },

  coinPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  coinDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: C.gold },
  coinText: { fontSize: 14, fontWeight: '800', color: C.textPrimary },
});
