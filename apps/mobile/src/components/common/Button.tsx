import React from 'react';
import {
  TouchableOpacity,
  TouchableOpacityProps,
  ActivityIndicator,
  StyleSheet,
  ViewStyle,
  Text,
  View,
} from 'react-native';
import { darkThemeColors, premiumGradient, spacing } from '../../theme/index.js';
import { GradientFill } from './GradientFill.js';

/**
 * The app's one button. Pill-shaped. `primary` is the white action (one per screen), `premium` the white→grey
 * sheen for Premium, `secondary` a quiet surface, `ghost` text only, `danger` for destructive actions.
 * (`gold` and `glass` are older names: they map to `premium` and `secondary`.)
 */
export interface ButtonProps extends TouchableOpacityProps {
  label: string;
  variant?: 'primary' | 'secondary' | 'glass' | 'ghost' | 'danger' | 'gold' | 'outline' | 'premium';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

type Resolved = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'premium';
const resolve = (v: ButtonProps['variant']): Resolved =>
  v === 'gold' ? 'premium' : v === 'glass' ? 'secondary' : (v ?? 'primary');

export const buttonTextColor = (variant: ButtonProps['variant']): string => {
  const v = resolve(variant);
  if (v === 'primary' || v === 'premium') return darkThemeColors.accentText;
  if (v === 'danger') return darkThemeColors.danger;
  return darkThemeColors.textPrimary;
};

export const Button: React.FC<ButtonProps> = ({
  label,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  leftIcon,
  rightIcon,
  fullWidth = false,
  style,
  accessibilityLabel,
  ...rest
}) => {
  const isDisabled = disabled || isLoading;
  const v = resolve(variant);
  const color = buttonTextColor(v);

  return (
    <TouchableOpacity
      style={[
        styles.base,
        styles[size],
        styles[v],
        fullWidth && styles.fullWidth,
        isDisabled && styles.disabled,
        style as ViewStyle,
      ]}
      disabled={isDisabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: isDisabled, busy: isLoading }}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      {...rest}
    >
      {v === 'premium' && <GradientFill colors={premiumGradient} />}
      {isLoading ? (
        <ActivityIndicator color={color} size="small" />
      ) : (
        <View style={styles.contentRow}>
          {leftIcon ? <View style={styles.iconLeft}>{leftIcon}</View> : null}
          <Text style={[styles.labelText, styles[`label_${size}`], { color }]} numberOfLines={1}>
            {label}
          </Text>
          {rightIcon ? <View style={styles.iconRight}>{rightIcon}</View> : null}
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    overflow: 'hidden',
    minHeight: 44,
  },
  fullWidth: { width: '100%' },
  contentRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  iconLeft: { marginRight: spacing.sm },
  iconRight: { marginLeft: spacing.sm },
  labelText: { fontWeight: '700', textAlign: 'center' },
  label_sm: { fontSize: 13, lineHeight: 18 },
  label_md: { fontSize: 15, lineHeight: 20 },
  label_lg: { fontSize: 16, lineHeight: 22 },
  sm: { minHeight: 36, paddingVertical: 6, paddingHorizontal: 14 },
  md: { minHeight: 46, paddingVertical: 11, paddingHorizontal: 20 },
  lg: { minHeight: 54, paddingVertical: 15, paddingHorizontal: 24 },
  primary: { backgroundColor: darkThemeColors.accent },
  premium: { backgroundColor: darkThemeColors.accent },
  secondary: {
    backgroundColor: darkThemeColors.surface,
    borderWidth: 1,
    borderColor: darkThemeColors.borderStrong,
  },
  outline: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: darkThemeColors.textPrimary },
  ghost: { backgroundColor: 'transparent' },
  danger: { backgroundColor: darkThemeColors.dangerBg },
  disabled: { opacity: 0.4 },
});
