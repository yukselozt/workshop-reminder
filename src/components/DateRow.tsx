import DateTimePicker from '@react-native-community/datetimepicker';
import { StyleSheet, Text, View } from 'react-native';

import { toIsoDate, toLocalDate } from '@/domain/dates';
import type { IsoDate } from '@/domain/types';
import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';

/** Label on the left, the system date button on the right. */
export function DateRow({
  label,
  value,
  onChange,
  minimum,
  maximum,
}: {
  label: string;
  value: IsoDate;
  onChange: (value: IsoDate) => void;
  minimum?: IsoDate;
  maximum?: IsoDate;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <DateTimePicker
        accessibilityLabel={label}
        mode="date"
        display="compact"
        locale="tr-TR"
        themeVariant="light"
        accentColor={colors.primary}
        value={toLocalDate(value)}
        minimumDate={minimum ? toLocalDate(minimum) : undefined}
        maximumDate={maximum ? toLocalDate(maximum) : undefined}
        onValueChange={(_event, date) => onChange(toIsoDate(date))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touchTarget.large,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  label: { fontSize: fontSize.body, fontWeight: '600', color: colors.text, flexShrink: 1 },
});
