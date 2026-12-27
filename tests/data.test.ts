import { beforeEach, describe, expect, it } from 'vitest';

import {
  deleteCustomer,
  deleteVehicle,
  findCustomerByPhone,
  findCustomerByPlate,
  getCustomerDetail,
  searchCustomers,
  updateCustomer,
} from '@/data/customers';
import type { Database } from '@/data/database';
import {
  getActiveReminders,
  getReminder,
  getSyncRecords,
  setReminderState,
} from '@/data/reminders';
import { migrate } from '@/data/schema';
import {
  deleteService,
  findOwnerConflict,
  getReminderEffect,
  getService,
  updateService,
} from '@/data/services';
import {
  DEFAULT_SETTINGS,
  getSettings,
  isBackupOverdue,
  saveLocalValue,
  saveSetting,
} from '@/data/settings';

import { addService, openTestDatabase } from './testDatabase';

let db: Database;
beforeEach(async () => {
  db = await openTestDatabase();
});

const activeDates = async () =>
  (await getActiveReminders(db)).map((r) => `${r.plate} ${r.serviceType} ${r.reminderDate}`).sort();

describe('database', () => {
  it('can be migrated again without losing data', async () => {
    await addService(db);
    await migrate(db);
    expect(await getActiveReminders(db)).toHaveLength(1);
  });

  it('rolls back a failed transaction and keeps working', async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.run(`INSERT INTO settings VALUES ('oilMonths', '6', 'x')`);
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect((await getSettings(db)).oilMonths).toBe(12);
  });

  it('keeps writes from other callers out of a running transaction', async () => {
    const failing = db.transaction(async (tx) => {
      await tx.run(`INSERT INTO settings VALUES ('oilMonths', '6', 'x')`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      throw new Error('stop');
    });
    const other = saveSetting(db, 'messageTemplate', 'Merhaba');
    await expect(failing).rejects.toThrow('stop');
    await other;
    expect(await getSettings(db)).toMatchObject({ oilMonths: 12, messageTemplate: 'Merhaba' });
  });
});

describe('new records', () => {
  it('creates customer, vehicle, service and reminder together', async () => {
    const { serviceId, reminderActive } = await addService(db, { km: 120000, note: 'Filtre' });
    expect(reminderActive).toBe(true);
    expect(await getService(db, serviceId)).toMatchObject({
      customerName: 'Ahmet Yılmaz',
      plate: '34ABC123',
      km: 120000,
      note: 'Filtre',
      reminderDate: '2027-12-27',
      status: 'pending',
    });
  });

  it('reuses a known customer and adds the second car', async () => {
    await addService(db);
    await addService(db, { plate: '06XY456' });
    const customer = await findCustomerByPhone(db, '+905321234567');
    expect(customer?.vehicles.map((v) => v.plate)).toEqual(['34ABC123', '06XY456']);
    expect(await searchCustomers(db, '')).toHaveLength(1);
    expect((await findCustomerByPlate(db, '06XY456'))?.id).toBe(customer?.id);
  });

  it('closes the older reminder of the same kind, so nobody is called for a job just done', async () => {
    await addService(db, { serviceDate: '2025-12-20', reminderDate: '2026-12-20' });
    await addService(db, { type: 'winter_tires', reminderDate: '2027-04-01' });
    expect(await getReminderEffect(db, '34ABC123', 'oil', '2026-12-27')).toMatchObject({
      closes: [{ date: '2026-12-20', type: 'oil' }],
      superseded: false,
    });
    await addService(db);
    expect(await activeDates()).toEqual([
      '34ABC123 oil 2027-12-27',
      '34ABC123 winter_tires 2027-04-01',
    ]);
  });

  it('treats winter and summer tires as the same kind', async () => {
    await addService(db, { type: 'winter_tires', reminderDate: '2027-04-01' });
    await addService(db, {
      type: 'summer_tires',
      serviceDate: '2027-04-03',
      reminderDate: '2027-11-01',
    });
    expect(await activeDates()).toEqual(['34ABC123 summer_tires 2027-11-01']);
  });

  it('does not let an old record typed in later replace a newer reminder', async () => {
    await addService(db);
    const old = await addService(db, { serviceDate: '2025-01-10', reminderDate: '2026-01-10' });
    expect(old.reminderActive).toBe(false);
    expect(await activeDates()).toEqual(['34ABC123 oil 2027-12-27']);
  });

  it('closes the answered reminder even when another kind of job was done', async () => {
    await addService(db, { serviceDate: '2025-12-20', reminderDate: '2026-12-20' });
    const [answered] = await getActiveReminders(db);
    await addService(db, {
      type: 'winter_tires',
      reminderDate: '2027-04-01',
      answeredReminderId: answered.reminderId,
    });
    expect((await getReminder(db, answered.reminderId))?.status).toBe('came');
    expect(await activeDates()).toEqual(['34ABC123 winter_tires 2027-04-01']);
  });
});

describe('a known plate with a different phone number', () => {
  const NEW_PHONE = '+905559998877';

  it('is reported and never saved without a decision', async () => {
    await addService(db);
    expect(await findOwnerConflict(db, '+905321234567', '34ABC123')).toBeNull();
    expect(await findOwnerConflict(db, NEW_PHONE, '34ABC123')).toMatchObject({
      registeredOwner: { name: 'Ahmet Yılmaz' },
      phoneOwner: null,
    });
    await expect(addService(db, { phone: NEW_PHONE })).rejects.toThrow('kayıtlı');
    expect(await searchCustomers(db, '')).toHaveLength(1);
  });

  it('can update the phone number of the same customer', async () => {
    await addService(db);
    await addService(db, { phone: NEW_PHONE, ownerResolution: 'update_phone' });
    const customers = await searchCustomers(db, '');
    expect(customers).toMatchObject([{ name: 'Ahmet Yılmaz', phone: NEW_PHONE }]);
  });

  it('can move a sold car to its new owner, together with its open reminders', async () => {
    await addService(db, { type: 'winter_tires', reminderDate: '2027-04-01' });
    await addService(db, { phone: NEW_PHONE, name: 'Veli', ownerResolution: 'transfer_vehicle' });
    expect(await searchCustomers(db, '')).toHaveLength(2);
    const reminders = await getActiveReminders(db);
    expect(reminders).toHaveLength(2);
    expect(reminders.every((r) => r.customerName === 'Veli' && r.phone === NEW_PHONE)).toBe(true);
  });
});

describe('from record to "Geldi"', () => {
  it('works through called, postponed and came', async () => {
    await addService(db, { serviceDate: '2025-12-20', reminderDate: '2026-12-20' });
    const [first] = await getActiveReminders(db);

    await setReminderState(db, first.reminderId, { status: 'called', date: first.reminderDate });
    expect((await getActiveReminders(db))[0].status).toBe('called');

    await setReminderState(db, first.reminderId, { status: 'postponed', date: '2027-01-03' });
    expect((await getActiveReminders(db))[0]).toMatchObject({
      status: 'postponed',
      reminderDate: '2027-01-03',
    });

    await addService(db, {
      serviceDate: '2027-01-03',
      reminderDate: '2028-01-03',
      answeredReminderId: first.reminderId,
    });
    const active = await getActiveReminders(db);
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ status: 'pending', reminderDate: '2028-01-03' });
    const detail = await getCustomerDetail(db, first.customerId);
    expect(detail?.vehicles[0].services.map((s) => s.reminder?.status)).toEqual([
      'pending',
      'came',
    ]);
  });
});

describe('editing and deleting', () => {
  it('reopens a called reminder only when its date changes', async () => {
    const { serviceId } = await addService(db);
    const [{ reminderId }] = await getActiveReminders(db);
    await setReminderState(db, reminderId, { status: 'called', date: '2027-12-27' });
    const update = {
      type: 'oil' as const,
      serviceDate: '2026-12-27',
      km: 5,
      note: null,
      reminderDate: '2027-12-27',
    };
    await updateService(db, serviceId, update);
    expect(await getService(db, serviceId)).toMatchObject({ status: 'called', km: 5 });
    await updateService(db, serviceId, { ...update, reminderDate: '2027-06-27' });
    expect(await getService(db, serviceId)).toMatchObject({
      status: 'pending',
      reminderDate: '2027-06-27',
    });
  });

  it('does not reopen a closed reminder', async () => {
    const { serviceId } = await addService(db);
    const [{ reminderId }] = await getActiveReminders(db);
    await setReminderState(db, reminderId, { status: 'not_interested', date: '2027-12-27' });
    await updateService(db, serviceId, {
      type: 'oil',
      serviceDate: '2026-12-27',
      km: null,
      note: null,
      reminderDate: '2027-01-01',
    });
    expect(await getActiveReminders(db)).toEqual([]);
  });

  it('removes a customer with everything attached, but reports it to the Apple sync', async () => {
    await addService(db);
    await addService(db, { plate: '06XY456' });
    await addService(db, { phone: '+905550000000', name: 'Veli', plate: '35VV35' });
    const customer = await findCustomerByPhone(db, '+905321234567');
    await deleteCustomer(db, customer?.id ?? '');
    expect(await activeDates()).toEqual(['35VV35 oil 2027-12-27']);
    expect(await findCustomerByPlate(db, '34ABC123')).toBeNull();
    expect((await getSyncRecords(db)).filter((r) => r.deleted)).toHaveLength(2);
  });

  it('removes a single vehicle or a single record', async () => {
    const { serviceId } = await addService(db);
    await addService(db, { plate: '06XY456' });
    await deleteService(db, serviceId);
    expect(await activeDates()).toEqual(['06XY456 oil 2027-12-27']);
    const customer = await findCustomerByPlate(db, '06XY456');
    const vehicle = customer?.vehicles.find(({ plate }) => plate === '06XY456');
    await deleteVehicle(db, vehicle?.id ?? '');
    expect(await activeDates()).toEqual([]);
  });

  it('can register a customer again after deleting', async () => {
    await addService(db);
    const before = await findCustomerByPhone(db, '+905321234567');
    await deleteCustomer(db, before?.id ?? '');
    await addService(db);
    const after = await findCustomerByPhone(db, '+905321234567');
    expect(after?.id).not.toBe(before?.id);
    expect(await activeDates()).toEqual(['34ABC123 oil 2027-12-27']);
  });

  it('rejects a phone or plate that belongs to someone else, without a partial change', async () => {
    await addService(db);
    await addService(db, { phone: '+905550000000', name: 'Veli', plate: '35VV35' });
    const ahmet = await findCustomerByPhone(db, '+905321234567');
    const id = ahmet?.id ?? '';
    const vehicles = ahmet?.vehicles ?? [];
    await expect(
      updateCustomer(db, id, { name: 'X', phone: '+905550000000', vehicles }),
    ).rejects.toThrow('Veli');
    await expect(
      updateCustomer(db, id, {
        name: 'X',
        phone: '+905321234567',
        vehicles: [{ ...vehicles[0], plate: '35VV35' }],
      }),
    ).rejects.toThrow('35 VV 35');
    expect(await findCustomerByPhone(db, '+905321234567')).toMatchObject({
      name: 'Ahmet Yılmaz',
      vehicles: [{ plate: '34ABC123' }],
    });
  });
});

describe('search', () => {
  it('finds by name without Turkish letters, by plate and by phone', async () => {
    await addService(db, { name: 'Şahin Işık' });
    await addService(db, { phone: '+905550000000', name: 'Veli', plate: '35VV35' });
    const names = async (query: string) => (await searchCustomers(db, query)).map((c) => c.name);
    expect(await names('ŞAHİN')).toEqual(['Şahin Işık']);
    expect(await names('isik')).toEqual(['Şahin Işık']);
    expect(await names('34 abc')).toEqual(['Şahin Işık']);
    expect(await names('0555')).toEqual(['Veli']);
    expect(await names('532 123')).toEqual(['Şahin Işık']);
    expect(await names('yok')).toEqual([]);
    expect(await names('')).toEqual(['Şahin Işık', 'Veli']);
  });

  it('shows the latest visit of any vehicle, by date and not by order of entry', async () => {
    const lastService = async () => (await searchCustomers(db, ''))[0].lastService;
    const { serviceId } = await addService(db, { type: 'winter_tires', serviceDate: '2026-11-20' });
    await addService(db, { plate: '06XY456', type: 'oil', serviceDate: '2026-03-01' });
    expect(await lastService()).toEqual({ type: 'winter_tires', date: '2026-11-20' });
    await addService(db, { plate: '06XY456', type: 'summer_tires', serviceDate: '2026-11-20' });
    expect(await lastService()).toEqual({ type: 'summer_tires', date: '2026-11-20' });

    const vehicles = (await findCustomerByPlate(db, '06XY456'))?.vehicles ?? [];
    await deleteVehicle(db, vehicles.find(({ plate }) => plate === '06XY456')?.id ?? '');
    expect(await lastService()).toEqual({ type: 'winter_tires', date: '2026-11-20' });
    await deleteService(db, serviceId);
    expect(await lastService()).toBeNull();
  });
});

describe('settings', () => {
  it('returns defaults, stores changes and hides local values', async () => {
    expect(await getSettings(db)).toEqual(DEFAULT_SETTINGS);
    await saveSetting(db, 'notificationTime', { hour: 8, minute: 30 });
    await saveLocalValue(db, 'appleReminderListId', 'list');
    expect(await getSettings(db)).toEqual({
      ...DEFAULT_SETTINGS,
      notificationTime: { hour: 8, minute: 30 },
    });
  });

  it('warns about the backup after seven days, but not without records', async () => {
    const day = (n: number) => new Date(2026, 11, n, 12);
    expect(await isBackupOverdue(db, day(27))).toBe(false);
    await addService(db, {}, day(1));
    expect(await isBackupOverdue(db, day(7))).toBe(false);
    expect(await isBackupOverdue(db, day(8))).toBe(true);
    await saveSetting(db, 'lastBackupAt', day(8).toISOString());
    expect(await isBackupOverdue(db, day(14))).toBe(false);
    expect(await isBackupOverdue(db, day(15))).toBe(true);
  });
});
