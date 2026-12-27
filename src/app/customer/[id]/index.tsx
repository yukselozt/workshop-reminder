import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { HeaderButton } from '@/components/HeaderButton';
import { QueryError } from '@/components/QueryError';
import { showToast } from '@/components/Toast';
import { getDatabase } from '@/data/connection';
import { deleteCustomer, getCustomerDetail, type ServiceRecord } from '@/data/customers';
import { setReminderState } from '@/data/reminders';
import { formatShortDate } from '@/domain/dates';
import { SERVICE_LABELS, STATUS_LABELS } from '@/domain/labels';
import { formatPhone } from '@/domain/phone';
import { formatPlate } from '@/domain/plate';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { callPhone, openWhatsApp } from '@/services/contact';
import { confirm, showError } from '@/services/dialogs';
import { dataChanged } from '@/services/sync';
import { colors, fontSize, radius, spacing } from '@/theme';

const formatKm = (km: number) => `${km.toString().replace(/\B(?=(\d{3})+$)/g, '.')} km`;

async function reopenReminder({ id, date }: NonNullable<ServiceRecord['reminder']>) {
  try {
    await setReminderState(await getDatabase(), id, { status: 'pending', date });
    dataChanged();
    showToast(`Hatırlatma yeniden açıldı: ${formatShortDate(date)}`);
  } catch (error) {
    showError('Kaydedilemedi', error);
  }
}

function ServiceRow({ service }: { service: ServiceRecord }) {
  const { reminder } = service;
  return (
    <View style={styles.service}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Kaydı düzenler"
        onPress={() => router.push(`/service/${service.id}`)}
        style={({ pressed }) => [styles.serviceText, pressed && styles.pressed]}
      >
        <Text style={styles.serviceTitle}>
          {SERVICE_LABELS[service.type]} · {formatShortDate(service.serviceDate)}
        </Text>
        {service.km !== null && <Text style={styles.detail}>{formatKm(service.km)}</Text>}
        {service.note && <Text style={styles.detail}>{service.note}</Text>}
        {reminder && (
          <Text style={styles.detail}>
            Hatırlatma: {formatShortDate(reminder.date)} ({STATUS_LABELS[reminder.status]})
          </Text>
        )}
      </Pressable>
      {reminder?.status === 'not_interested' && (
        <Button
          label="Yeniden hatırlat"
          size="regular"
          variant="secondary"
          onPress={() => void reopenReminder(reminder)}
        />
      )}
    </View>
  );
}

export default function CustomerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useLiveQuery((db) => getCustomerDetail(db, id), [id]);

  if (error) return <QueryError error={error} />;
  if (data === undefined) return null;
  if (data === null) return <EmptyState title="Bu müşteri silinmiş" />;
  const customer = data;

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: `${customer.name} silinsin mi?`,
      message: 'Araçları, geçmiş işlemleri ve hatırlatmaları da silinir. Geri alınamaz.',
      confirmLabel: 'Sil',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await deleteCustomer(await getDatabase(), customer.id);
      router.back();
      dataChanged();
      showToast('Müşteri silindi.');
    } catch (reason) {
      showError('Silinemedi', reason);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderButton label="Düzenle" onPress={() => router.push(`/customer/${id}/edit`)} />
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <View>
          <Text style={styles.name} accessibilityRole="header">
            {customer.name}
          </Text>
          <Text style={styles.phone}>{formatPhone(customer.phone)}</Text>
        </View>
        <View style={styles.row}>
          <Button
            label="Ara"
            icon="phone.fill"
            onPress={() => void callPhone(customer.phone)}
            style={styles.grow}
          />
          <Button
            label="WhatsApp"
            icon="message.fill"
            variant="success"
            onPress={() => void openWhatsApp(customer.phone)}
            style={styles.grow}
          />
        </View>

        {customer.vehicles.map((vehicle) => (
          <View key={vehicle.id} style={styles.vehicle}>
            <Text style={styles.plate} accessibilityRole="header">
              {formatPlate(vehicle.plate)}
            </Text>
            {vehicle.services.map((service) => (
              <ServiceRow key={service.id} service={service} />
            ))}
            <Button
              label="Bu araca kayıt ekle"
              icon="plus"
              size="regular"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/service/new', params: { plate: vehicle.plate } })
              }
            />
          </View>
        ))}

        <Button label="Müşteriyi sil" variant="danger" onPress={() => void handleDelete()} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2, gap: spacing.lg },
  name: { fontSize: 26, fontWeight: '700', color: colors.text },
  phone: { marginTop: 2, fontSize: fontSize.body, color: colors.textMuted },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  grow: { flexGrow: 1 },
  vehicle: {
    padding: spacing.lg,
    gap: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  plate: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  service: {
    gap: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  serviceText: { gap: 2, minHeight: 44, justifyContent: 'center' },
  serviceTitle: { fontSize: fontSize.body, fontWeight: '600', color: colors.text },
  detail: { fontSize: fontSize.small, lineHeight: 21, color: colors.textMuted },
  pressed: { opacity: 0.6 },
});
