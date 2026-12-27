import { formatShortDate, toLocalDate } from './dates';
import { OPEN_STATUSES } from './callList';
import { DUE_LABELS, SERVICE_LABELS } from './labels';
import { formatPhone } from './phone';
import { formatPlate } from './plate';
import type { ReminderDetails, TimeOfDay } from './types';

const ID_LABEL = 'Hatırlatma kimliği:';

/** A reminder from our database together with what was last written to Apple Reminders. */
export type SyncRecord = ReminderDetails & {
  deleted: boolean;
  appleReminderId: string | null;
  appleSyncKey: string | null;
};

/** An item that currently exists in our Apple Reminders list. */
export type AppleItem = { id: string; notes: string | null; completed: boolean };

export type AppleReminderContent = {
  title: string;
  notes: string;
  dueAt: Date;
  completed: boolean;
};

export type AppleReminderChange =
  | { kind: 'create'; reminderId: string; content: AppleReminderContent; syncKey: string }
  | {
      kind: 'update';
      reminderId: string;
      itemId: string;
      content: AppleReminderContent;
      syncKey: string;
    }
  /** Already up to date, only our own bookkeeping has to be corrected. */
  | { kind: 'link'; reminderId: string; itemId: string; syncKey: string }
  | { kind: 'delete'; itemId: string };

export function buildAppleReminderContent(
  record: SyncRecord,
  time: TimeOfDay,
): AppleReminderContent {
  return {
    title: `${record.customerName} · ${formatPlate(record.plate)}`,
    notes: [
      `Zamanı gelen: ${DUE_LABELS[record.serviceType]}`,
      `Son işlem: ${SERVICE_LABELS[record.serviceType]}, ${formatShortDate(record.serviceDate)}`,
      `Telefon: ${formatPhone(record.phone)}`,
      '',
      `${ID_LABEL} ${record.reminderId}`,
    ].join('\n'),
    dueAt: toLocalDate(record.reminderDate, time),
    completed: !OPEN_STATUSES.includes(record.status),
  };
}

export function readReminderId(notes: string | null): string | null {
  const match = notes ? new RegExp(`${ID_LABEL}\\s*([0-9a-fA-F-]{36})`).exec(notes) : null;
  return match ? match[1].toLowerCase() : null;
}

function buildSyncKey({ title, notes, dueAt, completed }: AppleReminderContent): string {
  return JSON.stringify([title, notes, dueAt.toISOString(), completed]);
}

/**
 * Compares our reminders with the items in the Apple Reminders list.
 *
 * Items are matched by the id written in their notes, because Apple's own ids change when a
 * backup is restored on another phone. Items that belong to no known record are left alone:
 * on a new phone iCloud delivers them before the backup is restored.
 */
export function planAppleReminderChanges(
  records: readonly SyncRecord[],
  items: readonly AppleItem[],
  time: TimeOfDay,
): AppleReminderChange[] {
  const itemsByReminderId = new Map<string, AppleItem[]>();
  const itemsById = new Map(items.map((item) => [item.id, item]));
  for (const item of items) {
    const reminderId = readReminderId(item.notes);
    if (!reminderId) continue;
    const matches = itemsByReminderId.get(reminderId);
    if (matches) matches.push(item);
    else itemsByReminderId.set(reminderId, [item]);
  }

  const changes: AppleReminderChange[] = [];
  for (const record of records) {
    const matches = [...(itemsByReminderId.get(record.reminderId) ?? [])];
    const linked = record.appleReminderId ? itemsById.get(record.appleReminderId) : undefined;
    // The owner may have erased the id line from the notes; the stored Apple id still works.
    if (linked && !matches.includes(linked) && !readReminderId(linked.notes)) matches.push(linked);

    if (record.deleted) {
      for (const item of matches) changes.push({ kind: 'delete', itemId: item.id });
      continue;
    }

    const content = buildAppleReminderContent(record, time);
    const syncKey = buildSyncKey(content);
    const keep = matches.find((item) => item.id === record.appleReminderId) ?? matches[0];
    if (!keep) {
      if (!content.completed) {
        changes.push({ kind: 'create', reminderId: record.reminderId, content, syncKey });
      }
      continue;
    }

    for (const duplicate of matches) {
      if (duplicate !== keep) changes.push({ kind: 'delete', itemId: duplicate.id });
    }
    // An unchanged key means the owner's own edits in Apple Reminders are kept as they are.
    if (record.appleSyncKey !== syncKey) {
      const { reminderId } = record;
      changes.push({ kind: 'update', reminderId, itemId: keep.id, content, syncKey });
    } else if (record.appleReminderId !== keep.id) {
      const { reminderId } = record;
      changes.push({ kind: 'link', reminderId, itemId: keep.id, syncKey });
    }
  }
  return changes;
}
