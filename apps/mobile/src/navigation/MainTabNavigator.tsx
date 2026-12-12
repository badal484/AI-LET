import React, { useEffect, useRef } from 'react';
import { Animated, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { createBottomTabNavigator, BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeScreen } from '../screens/explore/HomeScreen.js';
import { ConversationsScreen } from '../screens/conversations/ConversationsScreen.js';
import { PremiumTabScreen } from '../screens/subscription/PremiumTabScreen.js';
import { ProfileScreen } from '../screens/profile/ProfileScreen.js';
import type { MainTabParamList } from './types.js';
import { Icon, IconName } from '../components/common/Icon.js';
import { useUnreadChats } from '../services/realtime/useUnreadChats.js';
import { tapFeedback, useReduceMotion } from '../utils/motion.js';
import { darkThemeColors as C, layout } from '../theme/index.js';

const ACTIVE = C.textPrimary;
const INACTIVE = C.textMuted;


/** The tab's icon springs a little when the tab becomes active; the unread badge pops in when it appears. */
const TabIcon: React.FC<{ name: IconName; focused: boolean; badge: number }> = ({ name, focused, badge }) => {
  const reduceMotion = useReduceMotion();
  const pop = useRef(new Animated.Value(1)).current;
  const badgeScale = useRef(new Animated.Value(badge > 0 ? 1 : 0)).current;
  useEffect(() => {
    if (!focused || reduceMotion) return;
    pop.setValue(0.82);
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 12 }).start();
  }, [focused, pop, reduceMotion]);
  useEffect(() => {
    const to = badge > 0 ? 1 : 0;
    if (reduceMotion) badgeScale.setValue(to);
    else Animated.spring(badgeScale, { toValue: to, useNativeDriver: true, speed: 16, bounciness: 10 }).start();
  }, [badge, badgeScale, reduceMotion]);
  return (
    <View style={styles.iconWrapper}>
      <Animated.View style={{ transform: [{ scale: pop }] }}>
        <Icon name={name} size={21} color={focused ? C.accentText : INACTIVE} />
      </Animated.View>
      {/* Chats with unread messages (live), like WhatsApp */}
      <Animated.View style={[styles.unreadBadge, { transform: [{ scale: badgeScale }] }]} pointerEvents="none">
        {badge > 0 && <Text style={styles.unreadBadgeText}>{badge > 99 ? '99+' : badge}</Text>}
      </Animated.View>
    </View>
  );
};

const Tab = createBottomTabNavigator<MainTabParamList>();

const CustomTabBar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const insets = useSafeAreaInsets();
  const unreadChats = useUnreadChats();

  return (
    <View
      style={[
        styles.tabBarContainer,
        { bottom: Math.max(insets.bottom, 8) + 4 },
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.tabBarInner}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const isFocused = state.index === index;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              tapFeedback();
              navigation.navigate(route.name);
            }
          };

          let iconName: IconName = 'home';
          let label = 'Home';

          if (route.name === 'Home') {
            iconName = 'home';
            label = 'Home';
          } else if (route.name === 'Conversations') {
            iconName = 'chat';
            label = 'Chats';
          } else if (route.name === 'BuyPro') {
            iconName = 'diamond';
            label = 'Premium';
          } else if (route.name === 'Profile') {
            iconName = 'user';
            label = 'Profile';
          }

          const activeColor = isFocused ? ACTIVE : INACTIVE;

          return (
            <TouchableOpacity
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              onPress={onPress}
              style={styles.tabButton}
              activeOpacity={0.75}
            >
              {/* The open tab is a white pill with its name; the others are just icons. */}
              <View style={[styles.tabPill, isFocused && styles.tabPillOn]}>
                <TabIcon name={iconName} focused={isFocused} badge={route.name === 'Conversations' ? unreadChats : 0} />
                {isFocused ? (
                  <Text style={[styles.tabLabel, { color: activeColor }, styles.activeLabelFont]} numberOfLines={1}>
                    {label}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

export const MainTabNavigator: React.FC = () => {
  const reduceMotion = useReduceMotion();
  return (
    <Tab.Navigator
      tabBar={(props) => <CustomTabBar {...props} />}
      // Switching tabs: a short shift towards the tab you picked, instead of a hard cut. None with reduce motion.
      screenOptions={{ headerShown: false, animation: reduceMotion ? 'none' : 'shift' }}
      // Open on Home: a new user sees the characters (not an empty Chats), and Home's "Continue with X" card
      // takes a returning user back to their latest chat in one tap.
      initialRouteName="Home"
      // Hide inactive tabs completely instead of "detaching" them. Detached tabs could stay touchable under the
      // visible one (RN 0.87 + Fabric): tapping a chat on Chats hit the Home card in the same spot and opened
      // the wrong character. Four tabs stay mounted, which also makes switching back instant.
      detachInactiveScreens={false}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Conversations" component={ConversationsScreen} />
      <Tab.Screen name="BuyPro" component={PremiumTabScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
};

const styles = StyleSheet.create({
  // A floating dock over the content (tab screens leave layout.tabBarClearance at the bottom).
  tabBarContainer: {
    position: 'absolute',
    left: layout.tabBarInset,
    right: layout.tabBarInset,
  },
  tabBarInner: {
    flexDirection: 'row',
    height: layout.tabBarHeight,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
    borderRadius: layout.tabBarHeight / 2,
    backgroundColor: C.surfaceElevated,
    borderWidth: 1,
    borderColor: C.borderStrong,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 14,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    overflow: 'hidden',
  },
  tabPillOn: {
    backgroundColor: C.accent,
  },
  iconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    height: 24,
  },
  unreadBadge: {
    position: 'absolute',
    top: -7,
    right: -11,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: C.danger,
    borderWidth: 2,
    borderColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    color: C.textPrimary,
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
  },
  tabLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  activeLabelFont: {
    fontWeight: '800',
    color: C.accentText,
  },
});
