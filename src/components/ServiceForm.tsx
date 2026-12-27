import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View, type TextInputInstance } from 'react-native';

import { getDatabase } from '@/data/connection';
import { findCustomerByPhone, findCustomerByPlate, type Customer } from '@/data/customers';
import {
  createService,
  deleteService,
  findOwnerConflict,
  getReminderEffect,
  updateService,
  type OwnerConflict,
  type OwnerResolution,
  type ServiceDetail,
} from '@/data/services';
import { OPEN_STATUSES } from '@/domain/callList';
import {
  addDays,
  addMonths,
  formatLongDate,
  formatShortDate,
  toIsoDate,
} from '@/domain/dates';
import { SERVICE_SHORT_LABELS } from '@/domain/labels';
import { formatPhone, normalizePhone } from '@/domain/phone';
import { formatPlate, isValidPlate, normalizePlate } from '@/domain/plate';
import { OIL_MONTH_OPTIONS, suggestReminderDate } from '@/domain/reminderRules';
import { SERVICE_TYPES, type IsoDate, type ServiceType, type Settings } from '@/domain/types';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { choose, confirm, showError } from '@/services/dialogs';
import { dataChanged, requestMissingPermissions } from '@/services/sync';
import { colors, fontSize, spacing } from '@/theme';

import { Button } from './Button';
import { Choices } from './Choices';
import { DateRow } from './DateRow';
import { Field, LabeledControl } from './Field';
import { HeaderButton } from './HeaderButton';
import { showToast } from './Toast';

type Props = {
  settings: Settings;
  /** Edits this record. Customer and plate are changed on the customer screen instead. */
  existing?: ServiceDetail;
  /** Fills in a known customer for a new record. */
  customer?: { name: string; phone: string; plate: string };
  /** The form was opened with "Geldi" for this reminder. */
  answered?: { reminderId: string; suggestedType: ServiceType };
};

type Errors = Partial<Record<'phone' | 'name' | 'plate' | 'type', string>>;

const TYPE_OPTIONS = SERVICE_TYPES.map((value) => ({ value, label: SERVICE_SHORT_LABELS[value] }));
const OIL_OPTIONS = OIL_MONTH_OPTIONS.map((value) => ({ value, label: `${value} ay` }));

function askOwner(
  { registeredOwner, phoneOwner }: OwnerConflict,
  plate: string,
): Promise<OwnerResolution | null> {
  const transfer = {
    value: 'transfer_vehicle' as const,
    label: phoneOwner ? `Araç artık ${phoneOwner.name} adına` : 'Araç el değiştirdi',
  };
  const updatePhone = { value: 'update_phone' as const, label: 'Müşterinin telefonu değişti' };
  return choose<OwnerResolution>(phoneOwner ? [transfer] : [updatePhone, transfer], {
    title: `${formatPlate(plate)} zaten kayıtlı`,
    message: `${registeredOwner.name}, ${formatPhone(registeredOwner.phone)}`,
  });
}

export function ServiceForm({ settings, existing, customer, answered }: Props) {
  const today = toIsoDate(new Date());

  const [phone, setPhone] = useState(customer ? formatPhone(customer.phone) : '');
  const [name, setName] = useState(customer?.name ?? '');
  const [plate, setPlate] = useState(customer ? formatPlate(customer.plate) : '');
  const [type, setType] = useState<ServiceType | null>(
    existing?.type ?? answered?.suggestedType ?? null,
  );
  const [serviceDate, setServiceDate] = useState<IsoDate>(existing?.serviceDate ?? today);
  const [km, setKm] = useState(existing?.km?.toString() ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [oilMonths, setOilMonths] = useState(settings.oilMonths);
  /** Set when the owner picked a date; otherwise the suggestion is used. */
  const [pickedReminderDate, setPickedReminderDate] = useState<IsoDate | null>(
    existing?.reminderDate ?? null,
  );

  const [knownCustomer, setKnownCustomer] = useState<Customer | null>(null);
  const [plateOwner, setPlateOwner] = useState<Customer | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const phoneInput = useRef<TextInputInstance>(null);
  const nameInput = useRef<TextInputInstance>(null);
  const plateInput = useRef<TextInputInstance>(null);
  /** Guards against a slow lookup answering for text that was changed meanwhile. */
  const latestLookup = useRef({ phone: '', plate: '' });
  /** What was filled in automatically, so it can be taken back when the phone changes. */
  const autofilled = useRef({ name: '', plate: '' });

  const reminderDate =
    pickedReminderDate ??
    (type ? suggestReminderDate(type, serviceDate, { ...settings, oilMonths }) : null);
  const reminderOpen = !existing || OPEN_STATUSES.includes(existing.status) || existing.status === 'called';
  const normalizedPlate = normalizePlate(plate);

  const { data: effect } = useLiveQuery(
    async (db) =>
      existing || !type || !isValidPlate(normalizedPlate)
        ? null
        : getReminderEffect(db, normalizedPlate, type, serviceDate),
    [normalizedPlate, type, serviceDate],
  );

  const edit = (field?: keyof Errors) => {
    setDirty(true);
    if (field) setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const takeBackAutofill = () => {
    const filled = autofilled.current;
    autofilled.current = { name: '', plate: '' };
    if (filled.name) setName((value) => (value === filled.name ? '' : value));
    if (filled.plate) setPlate((value) => (value === filled.plate ? '' : value));
  };

  const handlePhoneChange = async (text: string) => {
    setPhone(text);
    edit('phone');
    const normalized = normalizePhone(text) ?? '';
    if (normalized === latestLookup.current.phone) return;
    latestLookup.current.phone = normalized;
    setKnownCustomer(null);
    takeBackAutofill();
    if (!normalized) return;

    const found = await findCustomerByPhone(await getDatabase(), normalized);
    if (!found || latestLookup.current.phone !== normalized) return;
    setKnownCustomer(found);
    setName(found.name);
    autofilled.current.name = found.name;
    if (found.vehicles.length === 1) {
      const onlyPlate = formatPlate(found.vehicles[0].plate);
      setPlate((value) => {
        if (value.trim() !== '') return value;
        autofilled.current.plate = onlyPlate;
        return onlyPlate;
      });
      Keyboard.dismiss();
    }
  };

  const handlePlateChange = async (text: string) => {
    setPlate(text);
    edit('plate');
    const normalized = normalizePlate(text);
    latestLookup.current.plate = normalized;
    setPlateOwner(null);
    if (!isValidPlate(normalized)) return;

    const owner = await findCustomerByPlate(await getDatabase(), normalized);
    if (!owner || latestLookup.current.plate !== normalized) return;
    setPlateOwner(owner);
    // A complete phone number that differs is a question for the owner, not a typo to fix.
    if (latestLookup.current.phone === '') {
      latestLookup.current.phone = owner.phone;
      setPhone(formatPhone(owner.phone));
      setName(owner.name);
      setKnownCustomer(owner);
      setErrors({});
    }
  };

  const validate = () => {
    const values = {
      phone: normalizePhone(phone),
      name: name.trim(),
      plate: normalizedPlate,
      type,
      reminderDate,
    };
    const found: Errors = {};
    if (!existing) {
      if (!values.phone) found.phone = 'Telefonu başında 0 ile, eksiksiz yaz.';
      if (!values.name) found.name = 'Müşterinin adını yaz.';
      if (!isValidPlate(values.plate)) found.plate = 'Plakayı yaz, örneğin 34 ABC 123.';
    }
    if (!values.type) found.type = 'Yapılan işlemi seç.';
    setErrors(found);
    if (found.phone) phoneInput.current?.focus();
    else if (found.name) nameInput.current?.focus();
    else if (found.plate) plateInput.current?.focus();
    return Object.keys(found).length === 0 ? values : null;
  };

  const saveNew = async (values: NonNullable<ReturnType<typeof validate>>) => {
    if (!values.phone || !values.type || !values.reminderDate) return;
    const db = await getDatabase();
    const conflict = await findOwnerConflict(db, values.phone, values.plate);
    const ownerResolution = conflict ? await askOwner(conflict, values.plate) : null;
    if (conflict && !ownerResolution) return;

    const { reminderActive } = await createService(db, {
      phone: values.phone,
      name: values.name,
      plate: values.plate,
      type: values.type,
      reminderDate: values.reminderDate,
      serviceDate,
      km: km ? Number(km) : null,
      note: note.trim() || null,
      answeredReminderId: answered?.reminderId ?? null,
      ownerResolution,
    });
    dataChanged();
    router.back();
    showToast(
      reminderActive
        ? `Kaydedildi. Hatırlatma: ${formatLongDate(values.reminderDate)}`
        : 'Kaydedildi.',
    );
    requestMissingPermissions().catch((error: unknown) => showError('İzin istenemedi', error));
  };

  const saveExisting = async (id: string, values: NonNullable<ReturnType<typeof validate>>) => {
    if (!values.type || !values.reminderDate) return;
    await updateService(await getDatabase(), id, {
      type: values.type,
      reminderDate: values.reminderDate,
      serviceDate,
      km: km ? Number(km) : null,
      note: note.trim() || null,
    });
    dataChanged();
    router.back();
    showToast('Kaydedildi.');
  };

  const handleSave = async () => {
    const values = validate();
    if (!values || busy) return;
    setBusy(true);
    try {
      await (existing ? saveExisting(existing.id, values) : saveNew(values));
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
        message: 'Yazdıkların silinir.',
        confirmLabel: 'Çık',
        cancelLabel: 'Devam et',
        destructive: true,
      }));
    if (leave) router.back();
  };

  const handleDelete = async (id: string) => {
    const confirmed = await confirm({
      title: 'Bu kayıt silinsin mi?',
      message: 'Hatırlatması da silinir. Müşteri ve araç kalır.',
      confirmLabel: 'Sil',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await deleteService(await getDatabase(), id);
      dataChanged();
      router.back();
      showToast('Kayıt silindi.');
    } catch (error) {
      showError('Silinemedi', error);
    }
  };

  const phoneHint = knownCustomer ? `Kayıtlı müşteri: ${knownCustomer.name}` : null;
  const plateHint =
    plateOwner && plateOwner.phone !== normalizePhone(phone)
      ? `Bu plaka ${plateOwner.name} adına kayıtlı.`
      : null;

  return (
    <>
      <Stack.Screen
        options={{
          title: existing ? 'Kaydı düzenle' : 'Yeni kayıt',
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
        {existing ? (
          <View>
            <Text style={styles.summaryName}>{existing.customerName}</Text>
            <Text style={styles.summaryPlate}>{formatPlate(existing.plate)}</Text>
          </View>
        ) : (
          <>
            <Field
              ref={phoneInput}
              label="Telefon"
              value={phone}
              onChangeText={(text) => void handlePhoneChange(text)}
              hint={phoneHint}
              error={errors.phone}
              autoFocus={!customer}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              placeholder="05xx xxx xx xx"
            />
            <Field
              ref={nameInput}
              label="Ad"
              value={name}
              onChangeText={(text) => {
                setName(text);
                edit('name');
              }}
              error={errors.name}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => plateInput.current?.focus()}
            />
            {knownCustomer && knownCustomer.vehicles.length > 1 && (
              <LabeledControl label="Kayıtlı araçları">
                <Choices
                  options={knownCustomer.vehicles.map((vehicle) => ({
                    value: vehicle.plate,
                    label: formatPlate(vehicle.plate),
                  }))}
                  value={normalizedPlate}
                  onChange={(value) => void handlePlateChange(formatPlate(value))}
                />
              </LabeledControl>
            )}
            <Field
              ref={plateInput}
              label="Plaka"
              value={plate}
              onChangeText={(text) => void handlePlateChange(text)}
              onBlur={() => setPlate((value) => formatPlate(normalizePlate(value)))}
              hint={plateHint}
              error={errors.plate}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              placeholder="34 ABC 123"
            />
          </>
        )}

        <LabeledControl label="Yapılan işlem" error={errors.type}>
          <Choices
            options={TYPE_OPTIONS}
            value={type}
            onChange={(value) => {
              Keyboard.dismiss();
              setType(value);
              setPickedReminderDate(null);
              edit('type');
            }}
          />
        </LabeledControl>

        {type === 'oil' && reminderOpen && (
          <LabeledControl label="Sonraki yağ bakımı">
            <Choices
              options={OIL_OPTIONS}
              value={
                OIL_MONTH_OPTIONS.find(
                  (months) => addMonths(serviceDate, months) === reminderDate,
                ) ?? null
              }
              onChange={(months) => {
                setOilMonths(months);
                setPickedReminderDate(null);
                edit();
              }}
            />
          </LabeledControl>
        )}

        {reminderDate && reminderOpen && (
          <View style={styles.reminder}>
            <DateRow
              label="Hatırlatma"
              value={reminderDate}
              minimum={addDays(serviceDate, 1)}
              onChange={(date) => {
                setPickedReminderDate(date);
                edit();
              }}
            />
            {effect?.superseded ? (
              <Text style={styles.note}>
                Bu araç için daha yeni bir kayıt var. Bu kayda hatırlatma kurulmayacak.
              </Text>
            ) : (
              reminderDate < today && (
                <Text style={styles.note}>
                  Bu tarih geçmiş. Müşteri hemen gecikenler listesine girer.
                </Text>
              )
            )}
            {effect?.closes.map(({ id, date }) => (
              <Text key={id} style={styles.note}>
                Bu aracın {formatShortDate(date)} tarihli hatırlatması kapanacak.
              </Text>
            ))}
          </View>
        )}
        {!reminderOpen && <Text style={styles.note}>Bu kaydın hatırlatması kapanmış.</Text>}

        <DateRow
          label="İşlem tarihi"
          value={serviceDate}
          maximum={today}
          onChange={(date) => {
            setServiceDate(date);
            setPickedReminderDate(null);
            edit();
          }}
        />
        <Field
          label="Km (isteğe bağlı)"
          value={km}
          onChangeText={(text) => {
            setKm(text.replace(/\D/g, ''));
            edit();
          }}
          keyboardType="number-pad"
          maxLength={7}
        />
        <Field
          label="Not (isteğe bağlı)"
          value={note}
          onChangeText={(text) => {
            setNote(text);
            edit();
          }}
          minLines={3}
        />

        <Button label="Kaydet" disabled={busy} onPress={handleSave} />
        {existing && (
          <Button
            label="Kaydı sil"
            variant="danger"
            onPress={() => handleDelete(existing.id)}
            style={styles.delete}
          />
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2, gap: spacing.lg },
  summaryName: { fontSize: 24, fontWeight: '700', color: colors.text },
  summaryPlate: { marginTop: 2, fontSize: fontSize.body, fontWeight: '600', color: colors.text },
  reminder: { gap: spacing.sm },
  note: { fontSize: fontSize.small, lineHeight: 21, color: colors.textMuted },
  delete: { marginTop: spacing.lg },
});
