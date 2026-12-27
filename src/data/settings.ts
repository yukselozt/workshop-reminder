import { daysBetween, toIsoDate } from '../domain/dates';
import { DEFAULT_MESSAGE_TEMPLATE } from '../domain/messageTemplate';
import type { Settings } from '../domain/types';
import type { Database } from './database';

export const DEFAULT_SETTINGS: Settings = {
  notificationTime: { hour: 9, minute: 0 },
  oilMonths: 12,
  summerSwitchDate: { month: 4, day: 1 },
  winterSwitchDate: { month: 11, day: 1 },
  messageTemplate: DEFAULT_MESSAGE_TEMPLATE,
  lastBackupAt: null,
};

/** Belongs to this phone only. Stored next to the settings, but never written to a backup. */
export type LocalKey = 'appleReminderListId';

export function isSettingKey(key: string): key is keyof Settings {
  return key in DEFAULT_SETTINGS;
}

export async function getSettings(db: Database): Promise<Settings> {
  const rows = await db.all<{ key: string; value: string }>('SELECT key, value FROM settings');
  const stored = rows
    .filter(({ key }) => isSettingKey(key))
    .map(({ key, value }) => [key, JSON.parse(value)]);
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(stored) };
}

async function writeValue(db: Database, key: string, value: unknown, now: Date): Promise<void> {
  await db.run(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), now.toISOString()],
  );
}

export async function saveSetting<K extends keyof Settings>(
  db: Database,
  key: K,
  value: Settings[K],
  now = new Date(),
): Promise<void> {
  await writeValue(db, key, value, now);
}

export async function getLocalValue(db: Database, key: LocalKey): Promise<string | null> {
  const row = await db.first<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? (JSON.parse(row.value) as string) : null;
}

export async function saveLocalValue(db: Database, key: LocalKey, value: string): Promise<void> {
  await writeValue(db, key, value, new Date());
}

const BACKUP_WARNING_DAYS = 7;

/** Counts from the first record while no backup exists, so a new user is not nagged on day one. */
export async function isBackupOverdue(db: Database, now = new Date()): Promise<boolean> {
  const first = await db.first<{ createdAt: string | null }>(
    'SELECT MIN(created_at) AS createdAt FROM services WHERE deleted_at IS NULL',
  );
  if (!first?.createdAt) return false;
  const { lastBackupAt } = await getSettings(db);
  const since = toIsoDate(new Date(lastBackupAt ?? first.createdAt));
  return daysBetween(since, toIsoDate(now)) >= BACKUP_WARNING_DAYS;
}
