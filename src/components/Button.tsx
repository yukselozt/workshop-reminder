import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';

import { Icon, type IconName } from './Icon';

type Variant = 'primary' | 'success' | 'secondary' | 'danger';

const VARIANTS: Record<Variant, { background: string; label: string }> = {
  primary: { background: colors.primary, label: colors.onPrimary },
  success: { background: colors.success, label: colors.onSuccess },
  secondary: { background: colors.primarySoft, label: colors.primary },
  danger: { background: colors.dangerSoft, label: colors.danger },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'large',
  icon,
  disabled = false,
  accessibilityLabel,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: keyof typeof touchTarget;
  icon?: IconName;
  disabled?: boolean;
  /** For buttons that repeat in a list, so VoiceOver says whom they belong to. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { background, label: labelColor } = VARIANTS[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, minHeight: touchTarget[size] },
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {icon && <Icon name={icon} color={labelColor} />}
      <Text
        style={[styles.label, size === 'regular' && styles.labelRegular, { color: labelColor }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  label: { fontSize: 18, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  labelRegular: { fontSize: fontSize.small },
});
