import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '@/theme';

import { Button } from './Button';

export function Banner({
  text,
  tone = 'warning',
  action,
}: {
  text: string;
  tone?: 'warning' | 'danger';
  action?: { label: string; onPress: () => void };
}) {
  const danger = tone === 'danger';
  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: danger ? colors.dangerSoft : colors.warningSoft },
      ]}
    >
      <Text style={[styles.text, { color: danger ? colors.danger : colors.warning }]}>{text}</Text>
      {action && (
        <Button label={action.label} onPress={action.onPress} size="regular" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  text: { fontSize: fontSize.small, lineHeight: 21, fontWeight: '500' },
});
