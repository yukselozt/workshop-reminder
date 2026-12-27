import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { describeDueDate } from '@/domain/callList';
import { daysBetween, formatShortDate, toIsoDate } from '@/domain/dates';
import { SERVICE_LABELS } from '@/domain/labels';
import { formatPlate } from '@/domain/plate';
import type { IsoDate, ReminderDetails } from '@/domain/types';
import { colors, fontSize, radius, spacing } from '@/theme';

import { Button } from './Button';

function describeCall(changedAt: string, today: IsoDate): string {
  const days = daysBetween(toIsoDate(new Date(changedAt)), today);
  return days <= 0 ? 'Bugün arandı' : `${days} gün önce arandı`;
}

export type ReminderActions = {
  onCall: (reminder: ReminderDetails) => void;
  onWhatsApp: (reminder: ReminderDetails) => void;
  onCalled: (reminder: ReminderDetails) => void;
  onCame: (reminder: ReminderDetails) => void;
  onPostpone: (reminder: ReminderDetails) => void;
  onNotInterested: (reminder: ReminderDetails) => void;
};

export function ReminderCard({
  reminder,
  today,
  actions,
}: {
  reminder: ReminderDetails;
  today: IsoDate;
  actions: ReminderActions;
}) {
  const called = reminder.status === 'called';
  const overdue = !called && reminder.reminderDate < today;
  const due = called
    ? describeCall(reminder.changedAt, today)
    : describeDueDate(reminder.reminderDate, today);
  const name = reminder.customerName;

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Müşteri kaydını açar"
        onPress={() => router.push(`/customer/${reminder.customerId}`)}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View style={styles.header}>
          <Text style={styles.name}>{name}</Text>
          <Text style={[styles.due, overdue && styles.dueOverdue]}>{due}</Text>
        </View>
        <Text style={styles.plate}>{formatPlate(reminder.plate)}</Text>
        <Text style={styles.service}>
          {SERVICE_LABELS[reminder.serviceType]} · {formatShortDate(reminder.serviceDate)}
        </Text>
      </Pressable>

      <View style={styles.row}>
        <Button
          label="Ara"
          icon="phone.fill"
          accessibilityLabel={`${name}, ara`}
          onPress={() => actions.onCall(reminder)}
          style={styles.grow}
        />
        <Button
          label="WhatsApp"
          icon="message.fill"
          variant="success"
          accessibilityLabel={`${name}, WhatsApp mesajı`}
          onPress={() => actions.onWhatsApp(reminder)}
          style={styles.grow}
        />
      </View>

      <View style={styles.row}>
        {!called && (
          <Button
            label="Arandı"
            size="regular"
            variant="secondary"
            accessibilityLabel={`${name}, arandı olarak işaretle`}
            onPress={() => actions.onCalled(reminder)}
            style={styles.growCompact}
          />
        )}
        <Button
          label="Geldi"
          size="regular"
          variant="secondary"
          accessibilityLabel={`${name} geldi, yeni kayıt aç`}
          onPress={() => actions.onCame(reminder)}
          style={styles.growCompact}
        />
        <Button
          label="Ertele"
          size="regular"
          variant="secondary"
          accessibilityLabel={`${name}, ertele`}
          onPress={() => actions.onPostpone(reminder)}
          style={styles.growCompact}
        />
        <Button
          label="İlgilenmiyor"
          size="regular"
          variant="secondary"
          accessibilityLabel={`${name} ilgilenmiyor`}
          onPress={() => actions.onNotInterested(reminder)}
          style={styles.growCompact}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  pressed: { opacity: 0.6 },
  header: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'baseline' },
  name: { flexGrow: 1, flexShrink: 1, fontSize: 21, fontWeight: '700', color: colors.text },
  due: { fontSize: fontSize.small, fontWeight: '600', color: colors.textMuted },
  dueOverdue: { color: colors.danger },
  plate: { marginTop: 2, fontSize: fontSize.body, fontWeight: '600', color: colors.text },
  service: { marginTop: 2, fontSize: fontSize.small, lineHeight: 21, color: colors.textMuted },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  /** No fixed share: a button that does not fit moves to the next line instead of being cut. */
  grow: { flexGrow: 1 },
  growCompact: { flexGrow: 1, paddingHorizontal: spacing.sm },
});
