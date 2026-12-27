import type { ReactNode, Ref } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';

import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';

/** Label above any control, with a hint or an error below it. */
export function LabeledControl({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string | null;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : (
        hint && <Text style={styles.hint}>{hint}</Text>
      )}
    </View>
  );
}

export function Field({
  label,
  hint,
  error,
  ref,
  minLines,
  style,
  ...input
}: TextInputProps & {
  label: string;
  hint?: string | null;
  error?: string | null;
  ref?: Ref<TextInputInstance>;
  /** Makes the field multiline with room for this many lines. It still grows with the text. */
  minLines?: number;
}) {
  const { fontScale } = useWindowDimensions();
  const multilineStyle = minLines
    ? [styles.multiline, { minHeight: minLines * LINE_HEIGHT * fontScale + 2 * spacing.md }]
    : null;
  return (
    <LabeledControl label={label} hint={hint} error={error}>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={error ?? hint ?? undefined}
        placeholderTextColor={colors.textMuted}
        multiline={minLines !== undefined}
        style={[styles.input, multilineStyle, error ? styles.inputError : null, style]}
        {...input}
      />
    </LabeledControl>
  );
}

const LINE_HEIGHT = 26;

const styles = StyleSheet.create({
  field: { gap: spacing.xs + 2 },
  label: { fontSize: fontSize.small, fontWeight: '600', color: colors.text },
  hint: { fontSize: fontSize.small, lineHeight: 20, color: colors.textMuted },
  error: { fontSize: fontSize.small, lineHeight: 20, color: colors.danger, fontWeight: '500' },
  input: {
    minHeight: touchTarget.large,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: fontSize.title,
    color: colors.text,
  },
  multiline: { lineHeight: LINE_HEIGHT, textAlignVertical: 'top' },
  inputError: { borderColor: colors.danger, borderWidth: 2 },
});
