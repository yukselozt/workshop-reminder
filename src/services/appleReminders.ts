// The new `expo-calendar` API in SDK 58 does not run in Expo Go. Expo Go only exposes
// the native module of the old API, so `legacy` is used here.
import * as Calendar from 'expo-calendar/legacy';

import type { Database } from '@/data/database';
import { getSyncRecords, saveAppleReminderLink } from '@/data/reminders';
import { getLocalValue, saveLocalValue } from '@/data/settings';
import {
  planAppleReminderChanges,
  readReminderId,
  type AppleItem,
  type AppleReminderContent,
} from '@/domain/appleReminderPlan';
import type { TimeOfDay } from '@/domain/types';

import type { PermissionState } from './permissions';

const LIST_TITLE = 'Tamirci Hatırlatma';
const LIST_COLOR = '#0B5CAD';

function toPermissionState(permission: Calendar.PermissionResponse): PermissionState {
  if (permission.granted) return 'granted';
  return permission.status === 'undetermined' ? 'undetermined' : 'denied';
}

export async function getRemindersPermission(): Promise<PermissionState> {
  return toPermissionState(await Calendar.getRemindersPermissionsAsync());
}

export async function requestRemindersPermission(): Promise<PermissionState> {
  return toPermissionState(await Calendar.requestRemindersPermissionsAsync());
}

/**
 * Usually one list. After moving to a new phone iCloud can deliver a second list with the
 * same name, and its reminders must be recognized too.
 */
async function findOurLists(db: Database): Promise<string[]> {
  const storedId = await getLocalValue(db, 'appleReminderListId');
  const lists = await Calendar.getCalendarsAsync(Calendar.EntityTypes.REMINDER);
  return lists
    .filter((list) => list.id === storedId || list.title === LIST_TITLE)
    .sort((a, b) => Number(b.id === storedId) - Number(a.id === storedId))
    .map((list) => list.id);
}

async function loadItems(listIds: string[]): Promise<AppleItem[]> {
  if (listIds.length === 0) return [];
  const reminders = await Calendar.getRemindersAsync(listIds, null, null, null);
  return reminders.flatMap(({ id, notes, completed }) =>
    id ? [{ id, notes: notes ?? null, completed: completed ?? false }] : [],
  );
}

function toAppleReminder({ title, notes, dueAt, completed }: AppleReminderContent) {
  return {
    title,
    notes,
    dueDate: dueAt,
    alarms: [{ absoluteDate: dueAt.toISOString() }],
    completed,
  };
}

export async function syncAppleReminders(db: Database, time: TimeOfDay): Promise<void> {
  const listIds = await findOurLists(db);
  const changes = planAppleReminderChanges(
    await getSyncRecords(db),
    await loadItems(listIds),
    time,
  );

  let targetListId = listIds.at(0);
  for (const change of changes) {
    switch (change.kind) {
      case 'create': {
        targetListId ??= await Calendar.createCalendarAsync({
          title: LIST_TITLE,
          color: LIST_COLOR,
          entityType: Calendar.EntityTypes.REMINDER,
        });
        const itemId = await Calendar.createReminderAsync(
          targetListId,
          toAppleReminder(change.content),
        );
        await saveAppleReminderLink(db, change.reminderId, itemId, change.syncKey);
        break;
      }
      case 'update':
        await Calendar.updateReminderAsync(change.itemId, toAppleReminder(change.content));
        await saveAppleReminderLink(db, change.reminderId, change.itemId, change.syncKey);
        break;
      case 'link':
        await saveAppleReminderLink(db, change.reminderId, change.itemId, change.syncKey);
        break;
      case 'delete':
        await Calendar.deleteReminderAsync(change.itemId);
        break;
    }
  }

  if (targetListId && targetListId !== (await getLocalValue(db, 'appleReminderListId'))) {
    await saveLocalValue(db, 'appleReminderListId', targetListId);
  }
}

/** Removes only what this app created. Reminders the owner added to the list stay. */
export async function deleteAppleReminders(db: Database): Promise<void> {
  for (const item of await loadItems(await findOurLists(db))) {
    if (readReminderId(item.notes)) await Calendar.deleteReminderAsync(item.id);
  }
}
