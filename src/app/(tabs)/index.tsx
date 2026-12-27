import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, SectionList, StyleSheet, Text, View } from 'react-native';

import { Banner } from '@/components/Banner';
import { BottomBar } from '@/components/BottomBar';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PostponeSheet } from '@/components/PostponeSheet';
import { QueryError } from '@/components/QueryError';
import { ReminderCard, type ReminderActions } from '@/components/ReminderCard';
import { showToast } from '@/components/Toast';
import { getDatabase } from '@/data/connection';
import { getActiveReminders, setReminderState, type ReminderState } from '@/data/reminders';
import { getSettings, isBackupOverdue } from '@/data/settings';
import { buildCallList } from '@/domain/callList';
import { formatLongDate, toIsoDate } from '@/domain/dates';
import { renderMessage } from '@/domain/messageTemplate';
import type { IsoDate, ReminderDetails } from '@/domain/types';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { callPhone, openWhatsApp } from '@/services/contact';
import { confirm, showError } from '@/services/dialogs';
import { getNotificationPermission } from '@/services/notifications';
import { dataChanged, getSyncError, requestMissingPermissions, requestSync } from '@/services/sync';
import { colors, fontSize, spacing } from '@/theme';

/** Saves the new state and offers to undo it, because the buttons are easy to hit by mistake. */
async function changeState(
  reminder: ReminderDetails,
  state: ReminderState,
  message: string,
): Promise<void> {
  const write = async (next: ReminderState) => {
    try {
      await setReminderState(await getDatabase(), reminder.reminderId, next);
      dataChanged();
      return true;
    } catch (error) {
      showError('Kaydedilemedi', error);
      return false;
    }
  };
  if (!(await write(state))) return;
  const previous = { status: reminder.status, date: reminder.reminderDate };
  showToast(message, { label: 'Geri al', onPress: () => void write(previous) });
}

function postponeTo(reminder: ReminderDetails, date: IsoDate): Promise<void> {
  return changeState(reminder, { status: 'postponed', date }, `Ertelendi: ${formatLongDate(date)}`);
}

export default function CallListScreen() {
  const [postponing, setPostponing] = useState<ReminderDetails | null>(null);
  const { data, error } = useLiveQuery(async (db) => {
    const today = toIsoDate(new Date());
    return {
      today,
      list: buildCallList(await getActiveReminders(db), today),
      settings: await getSettings(db),
      backupOverdue: await isBackupOverdue(db),
      notificationPermission: await getNotificationPermission(),
      syncError: getSyncError(),
    };
  }, []);

  const messageTemplate = data?.settings.messageTemplate ?? '';
  const actions = useMemo<ReminderActions>(
    () => ({
      onCall: (reminder) => void callPhone(reminder.phone),
      onWhatsApp: (reminder) =>
        void openWhatsApp(reminder.phone, renderMessage(messageTemplate, reminder)),
      onCalled: (reminder) =>
        void changeState(
          reminder,
          { status: 'called', date: reminder.reminderDate },
          `${reminder.customerName} arandı, gelmesi bekleniyor.`,
        ),
      onCame: (reminder) =>
        router.push({ pathname: '/service/new', params: { reminderId: reminder.reminderId } }),
      onPostpone: setPostponing,
      onNotInterested: async (reminder) => {
        const confirmed = await confirm({
          title: `${reminder.customerName} ilgilenmiyor mu?`,
          message: 'Bu hatırlatma listeden kalkar. Müşteri kaydı durur.',
          confirmLabel: 'İlgilenmiyor',
          destructive: true,
        });
        if (!confirmed) return;
        await changeState(
          reminder,
          { status: 'not_interested', date: reminder.reminderDate },
          'Listeden kaldırıldı.',
        );
      },
    }),
    [messageTemplate],
  );

  if (!data) return error ? <QueryError error={error} /> : null;

  const { today, list, backupOverdue, notificationPermission, syncError } = data;
  const sections = [
    { title: 'Gecikenler', data: list.overdue },
    { title: 'Bugün', data: list.today },
    { title: 'Önümüzdeki 7 gün', data: list.upcoming },
    { title: 'Arandı, gelmesi bekleniyor', data: list.awaiting },
  ].filter((section) => section.data.length > 0);

  return (
    <View style={styles.screen}>
      <SectionList
        sections={sections}
        keyExtractor={(reminder) => reminder.reminderId}
        contentContainerStyle={styles.content}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View style={styles.banners}>
            {notificationPermission === 'denied' && (
              <Banner
                tone="danger"
                text="Bildirimler kapalı. Zamanı gelen müşteriler için sabah uyarısı gelmez."
                action={{
                  label: "iPhone Ayarları'nı aç",
                  onPress: () => void Linking.openSettings(),
                }}
              />
            )}
            {notificationPermission === 'undetermined' && (
              <Banner
                text="Sabah uyarısı gelmesi için bildirim izni gerekiyor."
                action={{
                  label: 'İzin ver',
                  onPress: () =>
                    void requestMissingPermissions().catch((reason: unknown) =>
                      showError('İzin istenemedi', reason),
                    ),
                }}
              />
            )}
            {syncError && (
              <Banner
                tone="danger"
                text={syncError}
                action={{ label: 'Tekrar dene', onPress: () => void requestSync() }}
              />
            )}
            {backupOverdue && (
              <Banner
                text="7 gündür yedek alınmadı."
                action={{ label: 'Yedek al', onPress: () => router.navigate('/settings') }}
              />
            )}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {section.title} ({section.data.length})
          </Text>
        )}
        renderItem={({ item }) => <ReminderCard reminder={item} today={today} actions={actions} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          <EmptyState
            title="Aranacak kimse yok"
            text="Zamanı gelen müşteriler burada görünür."
          />
        }
      />
      <BottomBar>
        <Button label="Yeni kayıt" icon="plus" onPress={() => router.push('/service/new')} />
      </BottomBar>

      {postponing && (
        <PostponeSheet
          reminder={postponing}
          today={today}
          onCancel={() => setPostponing(null)}
          onPostpone={(date) => {
            setPostponing(null);
            void postponeTo(postponing, date);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.lg, paddingTop: 0 },
  banners: { gap: spacing.sm, paddingTop: spacing.lg },
  sectionTitle: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    fontSize: fontSize.body,
    fontWeight: '700',
    color: colors.text,
  },
  separator: { height: spacing.md },
});
