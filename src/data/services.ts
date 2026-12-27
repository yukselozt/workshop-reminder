import { relatedServiceTypes } from '../domain/reminderRules';
import type { IsoDate, ReminderStatus, ServiceType } from '../domain/types';
import { findCustomerByPhone, findCustomerByPlate, type Customer } from './customers';
import type { Database } from './database';
import { createId } from './ids';

/** What to do when a known plate is entered with a phone number that is not its owner's. */
export type OwnerResolution = 'update_phone' | 'transfer_vehicle';

export type OwnerConflict = {
  registeredOwner: Customer;
  /** The customer who already has the entered phone number, if any. */
  phoneOwner: Customer | null;
};

export type NewService = {
  phone: string;
  name: string;
  plate: string;
  type: ServiceType;
  serviceDate: IsoDate;
  km: number | null;
  note: string | null;
  reminderDate: IsoDate;
  /** The reminder this visit answers, when the form was opened with "Geldi". */
  answeredReminderId: string | null;
  ownerResolution: OwnerResolution | null;
};

export async function findOwnerConflict(
  db: Database,
  phone: string,
  plate: string,
): Promise<OwnerConflict | null> {
  const registeredOwner = await findCustomerByPlate(db, plate);
  if (!registeredOwner || registeredOwner.phone === phone) return null;
  return { registeredOwner, phoneOwner: await findCustomerByPhone(db, phone) };
}

async function insertCustomer(
  tx: Database,
  name: string,
  phone: string,
  timestamp: string,
): Promise<string> {
  const id = createId();
  await tx.run(
    'INSERT INTO customers (id, name, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    [id, name, phone, timestamp, timestamp],
  );
  return id;
}

/** Finds or creates the customer and the vehicle, and returns the vehicle id. */
async function resolveVehicle(tx: Database, input: NewService, timestamp: string): Promise<string> {
  const { phone, name, plate, ownerResolution } = input;
  const conflict = await findOwnerConflict(tx, phone, plate);
  if (conflict && !ownerResolution) throw new Error('Bu plaka başka bir müşteriye kayıtlı.');

  if (conflict && ownerResolution === 'update_phone') {
    if (conflict.phoneOwner) throw new Error('Bu telefon başka bir müşteriye kayıtlı.');
    await tx.run('UPDATE customers SET phone = ?, updated_at = ? WHERE id = ?', [
      phone,
      timestamp,
      conflict.registeredOwner.id,
    ]);
  }

  const customer = await findCustomerByPhone(tx, phone);
  const customerId = customer?.id ?? (await insertCustomer(tx, name, phone, timestamp));
  if (customer && customer.name !== name) {
    await tx.run('UPDATE customers SET name = ?, updated_at = ? WHERE id = ?', [
      name,
      timestamp,
      customerId,
    ]);
  }

  const vehicle = await tx.first<{ id: string; customerId: string }>(
    `SELECT v.id, v.customer_id AS customerId FROM vehicles v
     JOIN customers c ON c.id = v.customer_id
     WHERE v.plate = ? AND v.deleted_at IS NULL AND c.deleted_at IS NULL
     ORDER BY v.updated_at DESC`,
    [plate],
  );
  if (!vehicle) {
    const id = createId();
    await tx.run(
      'INSERT INTO vehicles (id, customer_id, plate, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [id, customerId, plate, timestamp, timestamp],
    );
    return id;
  }
  if (vehicle.customerId !== customerId) {
    await tx.run('UPDATE vehicles SET customer_id = ?, updated_at = ? WHERE id = ?', [
      customerId,
      timestamp,
      vehicle.id,
    ]);
  }
  return vehicle.id;
}

export type ReminderEffect = {
  /** Open reminders of the same kind that the new record makes obsolete. */
  closes: { id: string; date: IsoDate; type: ServiceType }[];
  /** A newer record of the same kind exists, so this one needs no reminder. */
  superseded: boolean;
};

/** Without this the owner would call customers whose oil was changed last week. */
export async function getReminderEffect(
  db: Database,
  plate: string,
  type: ServiceType,
  serviceDate: IsoDate,
): Promise<ReminderEffect> {
  const types = relatedServiceTypes(type);
  const sameKind = `
    v.plate = ? AND v.deleted_at IS NULL AND s.deleted_at IS NULL
    AND s.type IN (${types.map(() => '?').join(', ')})`;
  const newer = await db.first<{ id: string }>(
    `SELECT s.id FROM services s JOIN vehicles v ON v.id = s.vehicle_id
     WHERE ${sameKind} AND s.service_date > ?`,
    [plate, ...types, serviceDate],
  );
  const closes = await db.all<ReminderEffect['closes'][number]>(
    `SELECT r.id, r.reminder_date AS date, s.type
     FROM services s
     JOIN vehicles v ON v.id = s.vehicle_id
     JOIN reminders r ON r.service_id = s.id
     WHERE ${sameKind} AND s.service_date <= ? AND r.deleted_at IS NULL
       AND r.status IN ('pending', 'postponed', 'called')
     ORDER BY r.reminder_date`,
    [plate, ...types, serviceDate],
  );
  return { closes, superseded: newer !== null };
}

export async function createService(
  db: Database,
  input: NewService,
  now = new Date(),
): Promise<{ serviceId: string; reminderActive: boolean }> {
  const timestamp = now.toISOString();
  return db.transaction(async (tx) => {
    const vehicleId = await resolveVehicle(tx, input, timestamp);
    const effect = await getReminderEffect(tx, input.plate, input.type, input.serviceDate);

    const closedIds = new Set(effect.closes.map(({ id }) => id));
    if (input.answeredReminderId) closedIds.add(input.answeredReminderId);
    for (const id of closedIds) {
      await tx.run(
        `UPDATE reminders SET status = 'came', updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
        [timestamp, id],
      );
    }

    const serviceId = createId();
    await tx.run(
      `INSERT INTO services (id, vehicle_id, type, service_date, km, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        serviceId,
        vehicleId,
        input.type,
        input.serviceDate,
        input.km,
        input.note,
        timestamp,
        timestamp,
      ],
    );
    const status: ReminderStatus = effect.superseded ? 'came' : 'pending';
    await tx.run(
      `INSERT INTO reminders (id, service_id, reminder_date, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [createId(), serviceId, input.reminderDate, status, timestamp, timestamp],
    );
    return { serviceId, reminderActive: !effect.superseded };
  });
}

export type ServiceDetail = {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  plate: string;
  type: ServiceType;
  serviceDate: IsoDate;
  km: number | null;
  note: string | null;
  reminderDate: IsoDate;
  status: ReminderStatus;
};

export function getService(db: Database, id: string): Promise<ServiceDetail | null> {
  return db.first<ServiceDetail>(
    `SELECT s.id, c.id AS customerId, c.name AS customerName, c.phone, v.plate, s.type,
            s.service_date AS serviceDate, s.km, s.note,
            r.reminder_date AS reminderDate, r.status
     FROM services s
     JOIN vehicles v ON v.id = s.vehicle_id
     JOIN customers c ON c.id = v.customer_id
     JOIN reminders r ON r.service_id = s.id
     WHERE s.id = ? AND s.deleted_at IS NULL AND r.deleted_at IS NULL`,
    [id],
  );
}

export type ServiceUpdate = Pick<
  NewService,
  'type' | 'serviceDate' | 'km' | 'note' | 'reminderDate'
>;

export async function updateService(
  db: Database,
  id: string,
  update: ServiceUpdate,
  now = new Date(),
): Promise<void> {
  const timestamp = now.toISOString();
  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE services SET type = ?, service_date = ?, km = ?, note = ?, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [update.type, update.serviceDate, update.km, update.note, timestamp, id],
    );
    // A new date puts a customer who was already called back on the list. Closed stays closed.
    await tx.run(
      `UPDATE reminders SET reminder_date = ?, status = 'pending', updated_at = ?
       WHERE service_id = ? AND deleted_at IS NULL AND reminder_date <> ?
         AND status IN ('pending', 'postponed', 'called')`,
      [update.reminderDate, timestamp, id, update.reminderDate],
    );
  });
}

export async function deleteService(db: Database, id: string, now = new Date()): Promise<void> {
  const timestamp = now.toISOString();
  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE reminders SET deleted_at = ?, updated_at = ?
       WHERE service_id = ? AND deleted_at IS NULL`,
      [timestamp, timestamp, id],
    );
    await tx.run('UPDATE services SET deleted_at = ?, updated_at = ? WHERE id = ?', [
      timestamp,
      timestamp,
      id,
    ]);
  });
}
