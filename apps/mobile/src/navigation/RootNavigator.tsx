import { useReduceMotion } from '../utils/motion.js';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MainTabNavigator } from './MainTabNavigator.js';
import { ChatScreen } from '../screens/chat/ChatScreen.js';
import { CharacterDetailScreen } from '../screens/explore/CharacterDetailScreen.js';
import { CreatorProfileScreen } from '../screens/explore/CreatorProfileScreen.js';
import { CategoryBrowserScreen } from '../screens/explore/CategoryBrowserScreen.js';
import { CollectionDetailScreen } from '../screens/explore/CollectionDetailScreen.js';
import { SearchScreen } from '../screens/explore/SearchScreen.js';
import { PreferencesSettingsScreen } from '../screens/settings/PreferencesSettingsScreen.js';
import { MemorySettingsScreen } from '../screens/memory/MemorySettingsScreen.js';
import { PersonalizationSettingsScreen } from '../screens/settings/PersonalizationSettingsScreen.js';
import { NotificationPreferencesScreen } from '../screens/settings/NotificationPreferencesScreen.js';
import { NotificationCenterScreen } from '../screens/notifications/NotificationCenterScreen.js';
import { RemindersScreen } from '../screens/notifications/RemindersScreen.js';
import { SafetyPrivacyScreen } from '../screens/settings/SafetyPrivacyScreen.js';
import { PaywallScreen } from '../screens/subscription/PaywallScreen.js';
import { SubscriptionManagementScreen } from '../screens/subscription/SubscriptionManagementScreen.js';
import { CreditWalletScreen } from '../screens/subscription/CreditWalletScreen.js';
import { KnowledgeDocumentsScreen } from '../screens/knowledge/KnowledgeDocumentsScreen.js';
import { CreateCharacterScreen } from '../screens/creator/CreateCharacterScreen.js';
import { HelpScreen } from '../screens/help/HelpScreen.js';
import type { RootStackParamList } from './types.js';

import { darkThemeColors } from '../theme/index.js';
const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator: React.FC = () => {
  const reduceMotion = useReduceMotion();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        // Pages slide in from the right with swipe back (native). Sheets (Premium, coins) rise from the bottom;
        // Search fades in over where you were. Everything is instant with "reduce motion".
        animation: reduceMotion ? 'none' : 'ios_from_right',
        gestureEnabled: true,
        contentStyle: { backgroundColor: darkThemeColors.background },
      }}
      initialRouteName="MainTabs"
    >
      <Stack.Screen name="MainTabs" component={MainTabNavigator} />
      <Stack.Screen name="CreateCharacter" component={CreateCharacterScreen} />
      <Stack.Screen name="CharacterDetail" component={CharacterDetailScreen} />
      <Stack.Screen name="CreatorProfile" component={CreatorProfileScreen} />
      <Stack.Screen name="CategoryBrowser" component={CategoryBrowserScreen} />
      <Stack.Screen name="CollectionDetail" component={CollectionDetailScreen} />
      <Stack.Screen name="Search" component={SearchScreen} options={reduceMotion ? undefined : { animation: 'fade' }} />
      <Stack.Screen name="Chat" component={ChatScreen} />
      <Stack.Screen name="Paywall" component={PaywallScreen} options={reduceMotion ? undefined : { animation: 'slide_from_bottom' }} />
      <Stack.Screen name="SubscriptionManagement" component={SubscriptionManagementScreen} />
      <Stack.Screen name="CreditWallet" component={CreditWalletScreen} options={reduceMotion ? undefined : { animation: 'slide_from_bottom' }} />
      <Stack.Screen name="PreferencesSettings" component={PreferencesSettingsScreen} />
      <Stack.Screen name="MemorySettings" component={MemorySettingsScreen} />
      <Stack.Screen name="PersonalizationSettings" component={PersonalizationSettingsScreen} />
      <Stack.Screen name="NotificationSettings" component={NotificationPreferencesScreen} />
      <Stack.Screen name="NotificationCenter" component={NotificationCenterScreen} />
      <Stack.Screen name="Reminders" component={RemindersScreen} />
      <Stack.Screen name="SafetyPrivacySettings" component={SafetyPrivacyScreen} />
      <Stack.Screen name="Help" component={HelpScreen} />
      <Stack.Screen name="KnowledgeDocuments" component={KnowledgeDocumentsScreen} />
    </Stack.Navigator>
  );
};
