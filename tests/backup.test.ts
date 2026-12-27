import { beforeEach, describe, expect, it } from 'vitest';

import { createBackup, deleteAllData, parseBackup, restoreBackup } from '@/data/backup';
import { deleteCustomer, findCustomerByPhone, searchCustomers } from '@/data/customers';
import type { Database } from '@/data/database';
import { getActiveReminders, saveAppleReminderLink, setReminderState } from '@/data/reminders';
import { getLocalValue, getSettings, saveLocalValue, saveSetting } from '@/data/settings';

import { addService, openTestDatabase } from './testDatabase';

let db: Database;
beforeEach(async () => {
  db = await openTestDatabase();
  await addService(db, { note: 'Şu filtre "özel"' });
  await addService(db, { type: 'winter_tires', reminderDate: '2027-04-01' });
  await addService(db, { phone: '+905550000000', name: 'Veli', plate: '35VV35' });
});

/** Writes the file text and reads it back, exactly like the app does. */
const exportText = async (source: Database, now?: Date) =>
  JSON.stringify(await createBackup(source, now));

const TABLES = ['customers', 'vehicles', 'services', 'reminders'] as const;
const snapshot = async (source: Database) => {
  const { customers, vehicles, services, reminders } = await createBackup(source);
  return { customers, vehicles, services, reminders };
};
const counts = async (source: Database) => {
  const data = await snapshot(source);
  return TABLES.map((table) => data[table].length);
};

describe('backup and restore', () => {
  it('brings everything back on an empty phone', async () => {
    await saveSetting(db, 'notificationTime', { hour: 8, minute: 15 });
    const text = await exportText(db);
    const fresh = await openTestDatabase();
    expect(await restoreBackup(fresh, parseBackup(text))).toEqual({ customers: 2, services: 3 });
    expect(await snapshot(fresh)).toEqual(await snapshot(db));
    expect((await getSettings(fresh)).notificationTime).toEqual({ hour: 8, minute: 15 });
  });

  it('adds nothing when the same file is restored again', async () => {
    const backup = parseBackup(await exportText(db));
    const before = await snapshot(db);
    await restoreBackup(db, backup);
    await restoreBackup(db, backup);
    expect(await snapshot(db)).toEqual(before);
  });

  it('keeps newer changes and does not revive deleted customers', async () => {
    const backup = parseBackup(await exportText(db));
    const later = new Date(Date.now() + 60_000);
    const ahmet = await findCustomerByPhone(db, '+905321234567');
    await deleteCustomer(db, ahmet?.id ?? '', later);
    const [veli] = await getActiveReminders(db);
    await setReminderState(db, veli.reminderId, { status: 'called', date: '2027-12-27' }, later);

    await restoreBackup(db, backup);
    expect((await searchCustomers(db, '')).map((c) => c.name)).toEqual(['Veli']);
    expect((await getActiveReminders(db)).map((r) => r.status)).toEqual(['called']);
  });

  it('takes over newer rows from the backup', async () => {
    const old = parseBackup(await exportText(db));
    const [reminder] = await getActiveReminders(db);
    const later = new Date(Date.now() + 60_000);
    await setReminderState(
      db,
      reminder.reminderId,
      { status: 'postponed', date: '2028-01-01' },
      later,
    );
    const newer = parseBackup(await exportText(db));

    const phone = await openTestDatabase();
    await restoreBackup(phone, old);
    await restoreBackup(phone, newer);
    expect(await snapshot(phone)).toEqual(await snapshot(db));
  });

  it('merges into a customer and car that were typed in again before the restore', async () => {
    const backup = parseBackup(await exportText(db));
    const phone = await openTestDatabase();
    await addService(phone, { type: 'summer_tires', serviceDate: '2027-04-02' });
    await restoreBackup(phone, backup);
    const customers = await searchCustomers(phone, '');
    expect(customers.map((c) => [c.name, c.vehicles.length])).toEqual([
      ['Ahmet Yılmaz', 1],
      ['Veli', 1],
    ]);
    expect(await counts(phone)).toEqual([2, 2, 4, 4]);

    await restoreBackup(phone, backup);
    expect(await counts(phone)).toEqual([2, 2, 4, 4]);
  });

  it('remembers when the restored backup was taken', async () => {
    const taken = new Date(2026, 11, 20, 12);
    const phone = await openTestDatabase();
    await restoreBackup(phone, parseBackup(await exportText(db, taken)));
    expect((await getSettings(phone)).lastBackupAt).toBe(taken.toISOString());
  });

  it('leaves values of this phone out of the file and keeps its Apple links', async () => {
    await saveLocalValue(db, 'appleReminderListId', 'secret-list');
    const text = await exportText(db);
    expect(text).not.toContain('secret-list');

    const [reminder] = await getActiveReminders(db);
    await saveAppleReminderLink(db, reminder.reminderId, 'apple-1', 'key');
    await restoreBackup(db, parseBackup(text));
    const row = await db.first('SELECT apple_reminder_id FROM reminders WHERE id = ?', [
      reminder.reminderId,
    ]);
    expect(row).toEqual({ apple_reminder_id: 'apple-1' });
    expect(await getLocalValue(db, 'appleReminderListId')).toBe('secret-list');
  });

  it('can restore after all data was deleted', async () => {
    const text = await exportText(db);
    const before = await snapshot(db);
    await deleteAllData(db);
    expect(await counts(db)).toEqual([0, 0, 0, 0]);
    await restoreBackup(db, parseBackup(text));
    expect(await snapshot(db)).toEqual(before);
  });
});

describe('parseBackup', () => {
  it('rejects other files', () => {
    for (const text of ['', 'merhaba', '[]', 'null', '{}', '{"format":"other"}']) {
      expect(() => parseBackup(text)).toThrow('yedek dosyası değil');
    }
  });

  it('rejects a cut-off file, broken values and rows without a parent', async () => {
    const text = await exportText(db);
    expect(() => parseBackup(text.slice(0, -20))).toThrow('yedek dosyası değil');

    const damage = (change: (data: ReturnType<typeof parseBackup>) => void) => {
      const data = parseBackup(text);
      change(data);
      return () => parseBackup(JSON.stringify(data));
    };
    expect(damage((d) => d.customers.pop())).toThrow('bozuk');
    expect(damage((d) => (d.reminders[0].reminder_date = '2027-02-31'))).toThrow('bozuk');
    expect(damage((d) => (d.reminders[0].status = 'x'))).toThrow('bozuk');
    expect(damage((d) => (d.services[0].type = 'x'))).toThrow('bozuk');
    expect(damage((d) => (d.settings = [{ key: 'a', value: '{', updated_at: d.exportedAt }]))).toThrow(
      'bozuk',
    );
  });

  it('asks for an update when the file comes from a newer version', async () => {
    const data = { ...JSON.parse(await exportText(db)), version: 2 };
    expect(() => parseBackup(JSON.stringify(data))).toThrow('güncelle');
  });
});
