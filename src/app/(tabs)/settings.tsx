import DateTimePicker from '@react-native-community/datetimepicker';
import { useState, type ReactNode } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { CalendarPicker } from '@/components/CalendarPicker';
import { Choices } from '@/components/Choices';
import { Field, LabeledControl } from '@/components/Field';
import { QueryError } from '@/components/QueryError';
import { showToast } from '@/components/Toast';
import { getDatabase } from '@/data/connection';
import { getSettings, saveSetting } from '@/data/settings';
import {
  formatAnnualDate,
  formatLongDate,
  nextAnnualDate,
  toIsoDate,
  toLocalDate,
} from '@/domain/dates';
import { DEFAULT_MESSAGE_TEMPLATE, renderMessage } from '@/domain/messageTemplate';
import { OIL_MONTH_OPTIONS } from '@/domain/reminderRules';
import type { Settings } from '@/domain/types';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { getRemindersPermission, requestRemindersPermission } from '@/services/appleReminders';
import { pickAndRestoreBackup, shareBackup } from '@/services/backupFile';
import { confirm, showError, showMessage } from '@/services/dialogs';
import {
  getNotificationPermission,
  requestNotificationPermission,
  scheduleTestNotification,
} from '@/services/notifications';
import type { PermissionState } from '@/services/permissions';
import { dataChanged, deleteEverything } from '@/services/sync';
import { colors, fontSize, radius, spacing, touchTarget } from '@/theme';

type SeasonKey = 'summerSwitchDate' | 'winterSwitchDate';

const SEASONS: { key: SeasonKey; label: string }[] = [
  { key: 'summerSwitchDate', label: 'Yazlığa geçiş' },
  { key: 'winterSwitchDate', label: 'Kışlığa geçiş' },
];

const OIL_OPTIONS = OIL_MONTH_OPTIONS.map((value) => ({ value, label: `${value} ay` }));

const PERMISSION_LABELS: Record<PermissionState, string> = {
  granted: 'Açık',
  denied: 'Kapalı',
  undetermined: 'İzin verilmedi',
};

const TEST_DELAY_SECONDS = 60;

async function save<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  try {
    await saveSetting(await getDatabase(), key, value);
    dataChanged();
  } catch (error) {
    showError('Ayar kaydedilemedi', error);
  }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function PermissionRow({
  label,
  state,
  onRequest,
}: {
  label: string;
  state: PermissionState;
  onRequest: () => Promise<PermissionState>;
}) {
  const handlePress = async () => {
    // iOS shows its own question only once. After that only the Settings app can change it.
    if (state === 'denied') return Linking.openSettings();
    try {
      await onRequest();
      dataChanged();
    } catch (error) {
      showError('İzin istenemedi', error);
    }
  };
  return (
    <View style={styles.permission}>
      <Text style={styles.body}>
        {label}: <Text style={styles.strong}>{PERMISSION_LABELS[state]}</Text>
      </Text>
      {state !== 'granted' && (
        <Button
          label={state === 'denied' ? "iPhone Ayarları'nı aç" : 'İzin ver'}
          size="regular"
          onPress={() => void handlePress()}
        />
      )}
    </View>
  );
}

function MessageTemplate({ template }: { template: string }) {
  const [text, setText] = useState(template);
  const example = renderMessage(text, {
    customerName: 'Ahmet',
    plate: '34ABC123',
    serviceType: 'oil',
    reminderDate: toIsoDate(new Date()),
  });
  return (
    <>
      <Field
        label="Hazır mesaj"
        value={text}
        onChangeText={setText}
        multiline
        style={styles.template}
        hint="{ad}, {plaka}, {işlem} ve {tarih} yerine müşterinin bilgileri yazılır."
      />
      <Text style={styles.muted}>Örnek: {example}</Text>
      {text.trim() !== '' && text !== template && (
        <Button
          label="Mesajı kaydet"
          size="regular"
          onPress={() => void save('messageTemplate', text.trim())}
        />
      )}
      {text !== DEFAULT_MESSAGE_TEMPLATE && (
        <Button
          label="İlk haline döndür"
          size="regular"
          variant="secondary"
          onPress={() => {
            setText(DEFAULT_MESSAGE_TEMPLATE);
            void save('messageTemplate', DEFAULT_MESSAGE_TEMPLATE);
          }}
        />
      )}
    </>
  );
}

export default function SettingsScreen() {
  const [editingSeason, setEditingSeason] = useState<SeasonKey | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, error } = useLiveQuery(
    async (db) => ({
      settings: await getSettings(db),
      notifications: await getNotificationPermission(),
      reminders: await getRemindersPermission(),
    }),
    [],
  );

  if (!data) return error ? <QueryError error={error} /> : null;
  const { settings, notifications, reminders } = data;
  const today = toIsoDate(new Date());

  const run = async (errorTitle: string, task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } catch (reason) {
      showError(errorTitle, reason);
    } finally {
      setBusy(false);
    }
  };

  const handleTest = () =>
    run('Deneme bildirimi kurulamadı', async () => {
      if ((await requestNotificationPermission()) !== 'granted') {
        showMessage('Bildirim izni kapalı', "iPhone Ayarları'ndan bildirimlere izin ver.");
        return;
      }
      await scheduleTestNotification(TEST_DELAY_SECONDS);
      showMessage('Kuruldu', '1 dakika sonra gelecek. Uygulamayı kapatıp bekleyebilirsin.');
      dataChanged();
    });

  const handleBackup = () =>
    run('Yedek alınamadı', async () => {
      const confirmed = await confirm({
        title: 'Yedek al',
        message:
          'Dosyada müşterilerin adları ve telefonları bulunur. Yalnızca güvendiğin bir yere ' +
          "kaydet. Paylaşma ekranında “Dosyalar'a Kaydet”i seçebilirsin.",
        confirmLabel: 'Devam et',
      });
      if (!confirmed) return;
      if (await shareBackup()) {
        dataChanged();
        showToast('Yedek alındı.');
      }
    });

  const handleRestore = () =>
    run('Geri yüklenemedi', async () => {
      const summary = await pickAndRestoreBackup();
      if (!summary) return;
      dataChanged();
      showMessage(
        'Yedek yüklendi',
        `Dosyada ${summary.customers} müşteri ve ${summary.services} işlem vardı. ` +
          'Zaten kayıtlı olanlar tekrar eklenmedi.',
      );
    });

  const handleDeleteAll = () =>
    run('Silinemedi', async () => {
      const confirmed = await confirm({
        title: 'Bütün veriler silinsin mi?',
        message:
          'Müşteriler, işlemler, hatırlatmalar ve ayarlar bu telefondan silinir. ' +
          'Yedeğin yoksa geri getirilemez.',
        confirmLabel: 'Hepsini sil',
        destructive: true,
      });
      if (!confirmed) return;
      await deleteEverything();
      showToast('Bütün veriler silindi.');
    });

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Section title="Bildirimler">
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Sabah bildirim saati</Text>
            <DateTimePicker
              accessibilityLabel="Sabah bildirim saati"
              mode="time"
              display="compact"
              locale="tr-TR"
              themeVariant="light"
              accentColor={colors.primary}
              minuteInterval={5}
              value={toLocalDate(today, settings.notificationTime)}
              onValueChange={(_event, date) =>
                void save('notificationTime', {
                  hour: date.getHours(),
                  minute: date.getMinutes(),
                })
              }
            />
          </View>
          <PermissionRow
            label="Bildirimler"
            state={notifications}
            onRequest={requestNotificationPermission}
          />
          <PermissionRow
            label="Anımsatıcılar"
            state={reminders}
            onRequest={requestRemindersPermission}
          />
          <Button
            label="Deneme bildirimi gönder"
            variant="secondary"
            disabled={busy}
            onPress={() => void handleTest()}
          />
        </Section>

        <Section title="Hatırlatma zamanları">
          <LabeledControl label="Yağ bakımı">
            <Choices
              options={OIL_OPTIONS}
              value={settings.oilMonths}
              onChange={(months) => void save('oilMonths', months)}
            />
          </LabeledControl>
          {SEASONS.map(({ key, label }) => (
            <View key={key} style={styles.settingRow}>
              <Text style={styles.settingLabel}>{label}</Text>
              <Button
                label={formatAnnualDate(settings[key])}
                size="regular"
                variant="secondary"
                accessibilityLabel={`${label}: ${formatAnnualDate(settings[key])}, değiştir`}
                onPress={() => setEditingSeason(key)}
              />
            </View>
          ))}
          <Text style={styles.muted}>Değişiklik yalnızca yeni kayıtlarda kullanılır.</Text>
        </Section>

        <Section title="WhatsApp">
          {/* Remounts when a restore brings in another template. */}
          <MessageTemplate key={settings.messageTemplate} template={settings.messageTemplate} />
        </Section>

        <Section title="Yedek">
          <Text style={styles.body}>
            Son yedek:{' '}
            <Text style={styles.strong}>
              {settings.lastBackupAt
                ? formatLongDate(toIsoDate(new Date(settings.lastBackupAt)))
                : 'Hiç alınmadı'}
            </Text>
          </Text>
          <Text style={styles.muted}>
            Kayıtlar yalnızca bu telefonda durur. Telefon kaybolursa yedekten geri yüklenir.
          </Text>
          <Button label="Yedek al" disabled={busy} onPress={() => void handleBackup()} />
          <Button
            label="Yedekten geri yükle"
            variant="secondary"
            disabled={busy}
            onPress={() => void handleRestore()}
          />
        </Section>

        <Section title="Verileri sil">
          <Button
            label="Bütün verileri sil"
            variant="danger"
            disabled={busy}
            onPress={() => void handleDeleteAll()}
          />
        </Section>
      </ScrollView>

      {editingSeason && (
        <BottomSheet
          title={`${SEASONS.find(({ key }) => key === editingSeason)?.label} günü`}
          onCancel={() => setEditingSeason(null)}
        >
          <CalendarPicker
            initial={nextAnnualDate(today, settings[editingSeason])}
            confirmLabel="Kaydet"
            onConfirm={(date) => {
              const [, month, day] = date.split('-').map(Number);
              setEditingSeason(null);
              void save(editingSeason, { month, day });
            }}
          />
        </BottomSheet>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2, gap: spacing.lg },
  section: {
    padding: spacing.lg,
    gap: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  sectionTitle: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  settingRow: {
    minHeight: touchTarget.regular,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  settingLabel: { fontSize: fontSize.body, color: colors.text, flexShrink: 1 },
  permission: { gap: spacing.sm },
  body: { fontSize: fontSize.body, lineHeight: 24, color: colors.text },
  strong: { fontWeight: '700' },
  muted: { fontSize: fontSize.small, lineHeight: 21, color: colors.textMuted },
  template: { fontSize: fontSize.body, lineHeight: 24 },
});
