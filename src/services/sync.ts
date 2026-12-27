import { deleteAllData } from '@/data/backup';
import { notifyDataChanged } from '@/data/changes';
import { getDatabase } from '@/data/connection';
import { getActiveReminders } from '@/data/reminders';
import { getSettings } from '@/data/settings';
import { OPEN_STATUSES } from '@/domain/callList';
import { planDailyNotifications } from '@/domain/notificationPlan';

import {
  deleteAppleReminders,
  getRemindersPermission,
  requestRemindersPermission,
  syncAppleReminders,
} from './appleReminders';
import { describeError } from './dialogs';
import {
  applyDailyNotifications,
  cancelAllNotifications,
  getNotificationPermission,
  requestNotificationPermission,
} from './notifications';

let syncError: string | null = null;
let syncRequested = false;
let currentSync: Promise<void> | null = null;

/** Message of the last failed sync, or null when alarms and notifications are up to date. */
export function getSyncError(): string | null {
  return syncError;
}

async function syncNotifications(): Promise<void> {
  if ((await getNotificationPermission()) !== 'granted') return;
  const db = await getDatabase();
  const { notificationTime } = await getSettings(db);
  const reminders = (await getActiveReminders(db))
    .filter(({ status }) => OPEN_STATUSES.includes(status))
    .map(({ customerId, reminderDate }) => ({ customerId, date: reminderDate }));
  await applyDailyNotifications(planDailyNotifications(reminders, notificationTime, new Date()));
}

async function syncReminders(): Promise<void> {
  if ((await getRemindersPermission()) !== 'granted') return;
  const db = await getDatabase();
  await syncAppleReminders(db, (await getSettings(db)).notificationTime);
}

/** The two layers are independent: when one fails the other still has to be set up. */
async function syncOnce(): Promise<void> {
  const errors: string[] = [];
  try {
    await syncNotifications();
  } catch (error) {
    errors.push(`Bildirimler kurulamadı: ${describeError(error)}`);
  }
  try {
    await syncReminders();
  } catch (error) {
    errors.push(`Anımsatıcılar güncellenemedi: ${describeError(error)}`);
  }
  const message = errors.length > 0 ? errors.join('\n') : null;
  if (message !== syncError) {
    syncError = message;
    notifyDataChanged();
  }
}

/** Rebuilds notifications and Apple Reminders. A request during a run triggers one more run. */
export function requestSync(): Promise<void> {
  syncRequested = true;
  currentSync ??= (async () => {
    try {
      while (syncRequested) {
        syncRequested = false;
        await syncOnce();
      }
    } finally {
      currentSync = null;
    }
  })();
  return currentSync;
}

/** Call after every write: refreshes the screens and rebuilds the alarms. */
export function dataChanged(): void {
  notifyDataChanged();
  void requestSync();
}

/** Asks once, at a moment when the reason is clear: right after the first record was saved. */
export async function requestMissingPermissions(): Promise<void> {
  let asked = false;
  if ((await getNotificationPermission()) === 'undetermined') {
    await requestNotificationPermission();
    asked = true;
  }
  if ((await getRemindersPermission()) === 'undetermined') {
    await requestRemindersPermission();
    asked = true;
  }
  if (asked) dataChanged();
}

export async function deleteEverything(): Promise<void> {
  await currentSync;
  const db = await getDatabase();
  // Apple Reminders first: once the records are gone their counterparts cannot be found.
  if ((await getRemindersPermission()) === 'granted') await deleteAppleReminders(db);
  await cancelAllNotifications();
  await deleteAllData(db);
  dataChanged();
}
