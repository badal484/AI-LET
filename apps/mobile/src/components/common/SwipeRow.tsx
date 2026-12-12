import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { darkThemeColors as C } from '../../theme/index.js';
import { Icon, type IconName } from './Icon.js';

const ACTION_WIDTH = 88;

/**
 * A list row you can swipe left to reveal one action (e.g. Delete). Only a clearly sideways drag opens it,
 * so the list still scrolls normally; tapping the action or swiping back closes it.
 */
export const SwipeRow: React.FC<{
  children: React.ReactNode;
  actionLabel: string;
  actionIcon?: IconName;
  onAction: () => void;
}> = ({ children, actionLabel, actionIcon = 'trash', onAction }) => {
  const x = useRef(new Animated.Value(0)).current;
  const open = useRef(false);

  const settle = (toOpen: boolean) => {
    open.current = toOpen;
    Animated.spring(x, { toValue: toOpen ? -ACTION_WIDTH : 0, useNativeDriver: true, speed: 20, bounciness: 2 }).start();
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
        onPanResponderMove: (_e, g) => {
          const base = open.current ? -ACTION_WIDTH : 0;
          x.setValue(Math.max(-ACTION_WIDTH * 1.25, Math.min(0, base + g.dx)));
        },
        onPanResponderRelease: (_e, g) => {
          const base = open.current ? -ACTION_WIDTH : 0;
          settle(base + g.dx < -ACTION_WIDTH / 2 || g.vx < -0.5);
        },
        onPanResponderTerminate: () => settle(open.current),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.actionWrap}>
        <Pressable
          style={styles.action}
          onPress={() => {
            settle(false);
            onAction();
          }}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
        >
          <Icon name={actionIcon} size={18} color={C.textPrimary} />
          <Text style={styles.actionText}>{actionLabel}</Text>
        </Pressable>
      </View>
      <Animated.View style={[styles.front, { transform: [{ translateX: x }] }]} {...responder.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { position: 'relative' },
  actionWrap: { ...StyleSheet.absoluteFill, flexDirection: 'row', justifyContent: 'flex-end' },
  action: {
    width: ACTION_WIDTH,
    backgroundColor: C.danger,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  actionText: { color: C.textPrimary, fontSize: 12, fontWeight: '700' },
  front: { backgroundColor: C.background },
});
