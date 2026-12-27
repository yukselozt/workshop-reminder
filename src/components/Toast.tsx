import { useEffect, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fontSize, radius, spacing } from '@/theme';

type ToastMessage = { text: string; action?: { label: string; onPress: () => void } };

const VISIBLE_MS = 5000;

/** Height of the tab bar and the bar with the main button, plus a gap. */
const BOTTOM_OFFSET = 49 + 81 + spacing.sm;

let current: ToastMessage | null = null;
const listeners = new Set<() => void>();

function setCurrent(toast: ToastMessage | null): void {
  current = toast;
  for (const listener of listeners) listener();
}

export function showToast(text: string, action?: ToastMessage['action']): void {
  setCurrent({ text, action });
  AccessibilityInfo.announceForAccessibility(text);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Above the tab bar and the main button, where the thumb can reach "Geri al". */
export function ToastHost() {
  const toast = useSyncExternalStore(subscribe, () => current);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setCurrent(null), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  const { text, action } = toast;
  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: insets.bottom + BOTTOM_OFFSET }]}>
      <View style={styles.toast}>
        <Text style={styles.text}>{text}</Text>
        {action && (
          <Pressable
            accessibilityRole="button"
            hitSlop={spacing.sm}
            style={styles.action}
            onPress={() => {
              setCurrent(null);
              action.onPress();
            }}
          >
            <Text style={styles.actionLabel}>{action.label}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: spacing.lg, right: spacing.lg },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.text,
  },
  text: { flex: 1, fontSize: fontSize.small, lineHeight: 21, color: colors.surface },
  action: { minHeight: 44, justifyContent: 'center' },
  actionLabel: { fontSize: fontSize.body, fontWeight: '700', color: colors.linkOnDark },
});
