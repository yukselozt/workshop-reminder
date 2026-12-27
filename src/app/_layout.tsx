import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { Banner } from '@/components/Banner';
import { ToastHost } from '@/components/Toast';
import { getDatabase } from '@/data/connection';
import { describeError } from '@/services/dialogs';
import { onNotificationOpened } from '@/services/notifications';
import { dataChanged } from '@/services/sync';
import { colors, spacing } from '@/theme';

type Startup = 'loading' | 'ready' | { error: string };

export default function RootLayout() {
  const [startup, setStartup] = useState<Startup>('loading');

  const start = useCallback(async () => {
    try {
      await getDatabase();
      setStartup('ready');
      dataChanged();
    } catch (error) {
      setStartup({ error: describeError(error) });
    }
  }, []);

  useEffect(() => {
    void start();
  }, [start]);

  useEffect(() => {
    if (startup !== 'ready') return;
    // "Today" and the permissions may have changed while the app was in the background.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') dataChanged();
    });
    const stopListening = onNotificationOpened(() => router.navigate('/'));
    return () => {
      appState.remove();
      stopListening();
    };
  }, [startup]);

  if (startup === 'loading') return null;
  if (startup !== 'ready') {
    return (
      <View style={styles.error}>
        <Banner
          tone="danger"
          text={`Kayıtlar açılamadı. Uygulamayı silme, kayıtların kaybolabilir.\n${startup.error}`}
          action={{ label: 'Tekrar dene', onPress: () => void start() }}
        />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          // Since iOS 26 the header is see-through by default and covers the top of the screen.
          headerTransparent: false,
          headerBackButtonDisplayMode: 'minimal',
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.text },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        {/* Swiping down would throw away what was typed, so the forms close with a button. */}
        <Stack.Screen name="service/new" options={{ presentation: 'modal', gestureEnabled: false }} />
        <Stack.Screen
          name="service/[id]"
          options={{ presentation: 'modal', gestureEnabled: false }}
        />
        <Stack.Screen name="customer/[id]/index" options={{ title: 'Müşteri' }} />
        <Stack.Screen
          name="customer/[id]/edit"
          options={{ presentation: 'modal', gestureEnabled: false }}
        />
      </Stack>
      <ToastHost />
    </>
  );
}

const styles = StyleSheet.create({
  error: { flex: 1, justifyContent: 'center', padding: spacing.xl },
});
