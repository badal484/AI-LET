import { useReduceMotion } from '../utils/motion.js';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { LoginScreen } from '../screens/auth/LoginScreen.js';

import { darkThemeColors } from '../theme/index.js';
export type AuthStackParamList = {
  Login: undefined;
};

const Stack = createNativeStackNavigator<AuthStackParamList>();

/** Signing in is Google only (19 Oct 2026): one screen, no sign-up form or password reset. */
export const AuthNavigator: React.FC = () => {
  const reduceMotion = useReduceMotion();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        // Native Android/iOS transitions (smooth, swipe back), same as system apps.
        animation: reduceMotion ? 'none' : 'ios_from_right',
        contentStyle: { backgroundColor: darkThemeColors.background },
      }}
      initialRouteName="Login"
    >
      <Stack.Screen name="Login" component={LoginScreen} />
    </Stack.Navigator>
  );
};
