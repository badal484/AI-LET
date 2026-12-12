import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { prefersReducedMotion, tapFeedback } from '../../utils/motion.js';
import { Icon } from './Icon.js';

import { darkThemeColors } from '../../theme/index.js';
/**
 * Loveek's own dialog, instead of Android's grey system alert: the app's dark card, a clear title, a filled main
 * button, a quiet Cancel and a red button for destructive actions ("Forget me", "Delete account").
 * Same call as React Native's Alert, so any `Alert.alert(title, message, buttons)` becomes `AppAlert.alert(...)`.
 * <DialogHost /> is mounted once at the app root.
 */

export interface AppAlertButton {
  text?: string;
  onPress?: (value?: string) => void;
  style?: 'default' | 'cancel' | 'destructive';
}
interface AppAlertOptions {
  cancelable?: boolean;
  onDismiss?: () => void;
}
interface DialogRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AppAlertButton[];
  options?: AppAlertOptions;
}

let nextId = 1;
const queue: DialogRequest[] = [];
let notify: (() => void) | null = null;

export const AppAlert = {
  alert(title: string, message?: string, buttons?: AppAlertButton[], options?: AppAlertOptions): void {
    queue.push({ id: nextId++, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], options });
    notify?.();
  },
};

/** Mounted once (App root): shows the dialogs one after another. */
export const DialogHost: React.FC = () => {
  const [current, setCurrent] = useState<DialogRequest | null>(null);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    notify = () => setCurrent((c) => c ?? queue.shift() ?? null);
    notify();
    return () => {
      notify = null;
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    progress.setValue(prefersReducedMotion() ? 1 : 0);
    if (!prefersReducedMotion()) {
      Animated.timing(progress, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }
  }, [current, progress]);

  const close = (after?: () => void) => {
    setCurrent(null);
    // Let this one leave before the button's action (which may open another dialog) and the next in line.
    setTimeout(() => {
      after?.();
      setCurrent((c) => c ?? queue.shift() ?? null);
    }, 0);
  };

  const cancelButton = current?.buttons.find((b) => b.style === 'cancel');
  const dismiss = () => {
    if (!current) return;
    if (current.options?.cancelable === false && !cancelButton) return;
    close(() => {
      cancelButton?.onPress?.();
      current.options?.onDismiss?.();
    });
  };

  useEffect(() => {
    if (!current) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dismiss();
      return true;
    });
    return () => sub.remove();
  });

  if (!current) return null;
  const buttons = current.buttons;
  const stacked = buttons.length > 2 || buttons.some((b) => (b.text ?? '').length > 16);
  // Cancel first, the main action last (side by side: right; stacked: on top, so it's nearest the thumb's reach).
  const ordered = [...buttons.filter((b) => b.style === 'cancel'), ...buttons.filter((b) => b.style !== 'cancel')];
  const shown = stacked ? [...ordered].reverse() : ordered;
  const mainButton = [...buttons].reverse().find((b) => b.style !== 'cancel' && b.style !== 'destructive');
  const kindOf = (b: AppAlertButton): 'main' | 'danger' | 'quiet' =>
    b.style === 'destructive' ? 'danger' : b.style === 'cancel' ? 'quiet' : b === mainButton ? 'main' : 'quiet';
  // A risky choice (delete, forget) gets a small red warning mark.
  const risky = buttons.some((b) => b.style === 'destructive');

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <Animated.View style={[styles.backdrop, { opacity: progress }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityLabel="Close" />
        <Animated.View
          style={[styles.card, { transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }]}
          accessibilityRole="alert"
          accessibilityViewIsModal
        >
          {/* Only a risky choice gets a mark; everything else is just the words. */}
          {risky ? (
            <View style={styles.badge}>
              <Icon name="warning" size={20} color={darkThemeColors.danger} />
            </View>
          ) : null}
          <Text style={styles.title}>{current.title}</Text>
          {current.message ? <Text style={styles.message}>{current.message}</Text> : null}
          <View style={[styles.buttons, stacked && styles.buttonsStacked]}>
            {shown.map((b, i) => {
              const finalKind = kindOf(b);
              return (
                <Pressable
                  key={`${b.text}-${i}`}
                  onPress={() => {
                    tapFeedback();
                    close(() => b.onPress?.());
                  }}
                  style={({ pressed }) => [
                    styles.button,
                    !stacked && styles.buttonFlex,
                    finalKind === 'main' && styles.main,
                    finalKind === 'danger' && styles.danger,
                    finalKind === 'quiet' && styles.quiet,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                >
                  <Text style={[styles.buttonText, finalKind === 'main' && styles.mainText]} numberOfLines={2}>
                    {b.text ?? 'OK'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: darkThemeColors.scrim, alignItems: 'center', justifyContent: 'center', padding: 28 },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: darkThemeColors.surfaceElevated,
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 16,
    borderWidth: 1,
    borderColor: darkThemeColors.border,
    alignItems: 'stretch',
  },
  badge: { alignSelf: 'center', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 12, backgroundColor: darkThemeColors.dangerBg },
  title: { color: darkThemeColors.textPrimary, fontSize: 19, fontWeight: '700', letterSpacing: -0.2, textAlign: 'center' },
  message: { color: darkThemeColors.textSecondary, fontSize: 15, lineHeight: 21, marginTop: 6, textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 20 },
  buttonsStacked: { flexDirection: 'column' },
  button: { minHeight: 46, borderRadius: 999, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  buttonFlex: { flex: 1 },
  main: { backgroundColor: darkThemeColors.accent },
  danger: { backgroundColor: darkThemeColors.danger },
  quiet: { backgroundColor: darkThemeColors.surfaceHover },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  buttonText: { color: darkThemeColors.textPrimary, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  mainText: { color: darkThemeColors.accentText },
});
