import type { SyncRecord } from '../domain/appleReminderPlan';
import type { IsoDate, ReminderDetails, ReminderStatus } from '../domain/types';
import type { Database } from './database';

const DETAIL_COLUMNS = `
  r.id AS reminderId, r.reminder_date AS reminderDate, r.status, r.updated_at AS changedAt,
  s.id AS serviceId, s.type AS serviceType, s.service_date AS serviceDate,
  v.id AS vehicleId, v.plate,
  c.id AS customerId, c.name AS customerName, c.phone`;

const DETAIL_TABLES = `
  reminders r
  JOIN services s ON s.id = r.service_id
  JOIN vehicles v ON v.id = s.vehicle_id
  JOIN customers c ON c.id = v.customer_id`;

/** Every reminder that has not been closed, no matter how old it is. */
export function getActiveReminders(db: Database): Promise<ReminderDetails[]> {
  return db.all<ReminderDetails>(
    `SELECT ${DETAIL_COLUMNS} FROM ${DETAIL_TABLES}
     WHERE r.deleted_at IS NULL AND r.status IN ('pending', 'postponed', 'called')`,
  );
}

export function getReminder(db: Database, id: string): Promise<ReminderDetails | null> {
  return db.first<ReminderDetails>(
    `SELECT ${DETAIL_COLUMNS} FROM ${DETAIL_TABLES} WHERE r.id = ? AND r.deleted_at IS NULL`,
    [id],
  );
}

export type ReminderState = { status: ReminderStatus; date: IsoDate };

/** Also used for undo, by passing the state from before the change. */
export async function setReminderState(
  db: Database,
  id: string,
  { status, date }: ReminderState,
  now = new Date(),
): Promise<void> {
  await db.run(
    `UPDATE reminders SET status = ?, reminder_date = ?, updated_at = ?
     WHERE id = ? AND deleted_at IS NULL`,
    [status, date, now.toISOString(), id],
  );
}

/** Includes deleted reminders, because their Apple counterparts have to be removed. */
export async function getSyncRecords(db: Database): Promise<SyncRecord[]> {
  const rows = await db.all<Omit<SyncRecord, 'deleted'> & { deletedAt: string | null }>(
    `SELECT ${DETAIL_COLUMNS}, r.deleted_at AS deletedAt,
            r.apple_reminder_id AS appleReminderId, r.apple_sync_key AS appleSyncKey
     FROM ${DETAIL_TABLES}`,
  );
  return rows.map(({ deletedAt, ...row }) => ({ ...row, deleted: deletedAt !== null }));
}

/** Leaves updated_at alone: this is bookkeeping of one phone, not a change to the record. */
export async function saveAppleReminderLink(
  db: Database,
  reminderId: string,
  appleReminderId: string,
  syncKey: string,
): Promise<void> {
  await db.run('UPDATE reminders SET apple_reminder_id = ?, apple_sync_key = ? WHERE id = ?', [
    appleReminderId,
    syncKey,
    reminderId,
  ]);
}
