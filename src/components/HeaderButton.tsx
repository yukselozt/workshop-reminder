import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, fontSize, spacing } from '@/theme';

export function HeaderButton({
  label,
  onPress,
  bold = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  bold?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={spacing.sm}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dimmed]}
    >
      <Text style={[styles.label, bold && styles.bold]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  dimmed: { opacity: 0.45 },
  label: { fontSize: fontSize.body, color: colors.primary },
  bold: { fontWeight: '700' },
});
