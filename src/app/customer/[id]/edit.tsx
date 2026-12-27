import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { HeaderButton } from '@/components/HeaderButton';
import { QueryError } from '@/components/QueryError';
import { showToast } from '@/components/Toast';
import { getDatabase } from '@/data/connection';
import {
  deleteVehicle,
  getCustomerDetail,
  updateCustomer,
  type CustomerDetail,
  type Vehicle,
} from '@/data/customers';
import { formatPhone, normalizePhone } from '@/domain/phone';
import { formatPlate, isValidPlate, normalizePlate } from '@/domain/plate';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { confirm, showError } from '@/services/dialogs';
import { dataChanged } from '@/services/sync';
import { colors, spacing } from '@/theme';

function CustomerForm({ customer }: { customer: CustomerDetail }) {
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(formatPhone(customer.phone));
  const [vehicles, setVehicles] = useState<Vehicle[]>(() =>
    customer.vehicles.map(({ id, plate }) => ({ id, plate: formatPlate(plate) })),
  );
  const [submitted, setSubmitted] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const nameError = name.trim() ? null : 'Müşterinin adını yaz.';
  const phoneError = normalizePhone(phone) ? null : 'Telefonu başında 0 ile, eksiksiz yaz.';
  const plateError = (plate: string) =>
    isValidPlate(normalizePlate(plate)) ? null : 'Plakayı yaz, örneğin 34 ABC 123.';

  const handleSave = async () => {
    setSubmitted(true);
    const normalizedPhone = normalizePhone(phone);
    if (busy || nameError || !normalizedPhone) return;
    if (vehicles.some(({ plate }) => plateError(plate))) return;
    setBusy(true);
    try {
      await updateCustomer(await getDatabase(), customer.id, {
        name: name.trim(),
        phone: normalizedPhone,
        vehicles: vehicles.map(({ id, plate }) => ({ id, plate: normalizePlate(plate) })),
      });
      dataChanged();
      router.back();
      showToast('Kaydedildi.');
    } catch (error) {
      showError('Kaydedilemedi', error);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    const leave =
      !dirty ||
      (await confirm({
        title: 'Kaydetmeden çıkılsın mı?',
        message: 'Değişiklikler silinir.',
        confirmLabel: 'Çık',
        cancelLabel: 'Devam et',
        destructive: true,
      }));
    if (leave) router.back();
  };

  const handleDeleteVehicle = async (vehicle: Vehicle) => {
    const confirmed = await confirm({
      title: `${vehicle.plate} silinsin mi?`,
      message: 'Bu aracın geçmiş işlemleri ve hatırlatmaları da silinir. Geri alınamaz.',
      confirmLabel: 'Sil',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await deleteVehicle(await getDatabase(), vehicle.id);
      setVehicles((current) => current.filter(({ id }) => id !== vehicle.id));
      dataChanged();
    } catch (error) {
      showError('Silinemedi', error);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Müşteriyi düzenle',
          headerLeft: () => <HeaderButton label="Vazgeç" onPress={handleCancel} />,
          headerRight: () => (
            <HeaderButton label="Kaydet" bold disabled={busy} onPress={handleSave} />
          ),
        }}
      />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Field
          label="Ad"
          value={name}
          onChangeText={(text) => {
            setName(text);
            setDirty(true);
          }}
          error={submitted ? nameError : null}
          autoCapitalize="words"
          autoCorrect={false}
        />
        <Field
          label="Telefon"
          value={phone}
          onChangeText={(text) => {
            setPhone(text);
            setDirty(true);
          }}
          error={submitted ? phoneError : null}
          keyboardType="phone-pad"
        />
        {vehicles.map((vehicle, index) => (
          <Field
            key={vehicle.id}
            label={vehicles.length > 1 ? `${index + 1}. aracın plakası` : 'Plaka'}
            value={vehicle.plate}
            onChangeText={(plate) => {
              setVehicles((current) =>
                current.map((item) => (item.id === vehicle.id ? { ...item, plate } : item)),
              );
              setDirty(true);
            }}
            error={submitted ? plateError(vehicle.plate) : null}
            autoCapitalize="characters"
            autoCorrect={false}
          />
        ))}
        <Button label="Kaydet" disabled={busy} onPress={() => void handleSave()} />
        {vehicles.length > 1 &&
          vehicles.map((vehicle) => (
            <Button
              key={vehicle.id}
              label={`${vehicle.plate} aracını sil`}
              variant="danger"
              onPress={() => void handleDeleteVehicle(vehicle)}
            />
          ))}
      </ScrollView>
    </>
  );
}

export default function EditCustomerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: customer, error } = useLiveQuery((db) => getCustomerDetail(db, id), [id]);

  if (error) return <QueryError error={error} />;
  return customer ? <CustomerForm customer={customer} /> : null;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2, gap: spacing.lg },
});
