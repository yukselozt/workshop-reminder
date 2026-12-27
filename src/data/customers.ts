import { formatPlate, normalizePlate } from '../domain/plate';
import { foldText } from '../domain/text';
import type { IsoDate, ReminderStatus, ServiceType } from '../domain/types';
import type { Database } from './database';

export type Vehicle = { id: string; plate: string };

export type Customer = { id: string; name: string; phone: string; vehicles: Vehicle[] };

export type CustomerSummary = Customer & {
  /** The most recent visit with any of the vehicles. */
  lastService: { type: ServiceType; date: IsoDate } | null;
};

export type ServiceRecord = {
  id: string;
  type: ServiceType;
  serviceDate: IsoDate;
  km: number | null;
  note: string | null;
  reminder: { id: string; date: IsoDate; status: ReminderStatus } | null;
};

export type CustomerDetail = {
  id: string;
  name: string;
  phone: string;
  vehicles: (Vehicle & { services: ServiceRecord[] })[];
};

type CustomerRow = { id: string; name: string; phone: string };

function loadVehicles(db: Database, customerId: string): Promise<Vehicle[]> {
  return db.all<Vehicle>(
    `SELECT id, plate FROM vehicles
     WHERE customer_id = ? AND deleted_at IS NULL ORDER BY created_at, plate`,
    [customerId],
  );
}

export async function findCustomerByPhone(db: Database, phone: string): Promise<Customer | null> {
  const row = await db.first<CustomerRow>(
    `SELECT id, name, phone FROM customers
     WHERE phone = ? AND deleted_at IS NULL ORDER BY updated_at DESC`,
    [phone],
  );
  return row && { ...row, vehicles: await loadVehicles(db, row.id) };
}

export async function findCustomerByPlate(db: Database, plate: string): Promise<Customer | null> {
  const row = await db.first<CustomerRow>(
    `SELECT c.id, c.name, c.phone FROM vehicles v
     JOIN customers c ON c.id = v.customer_id
     WHERE v.plate = ? AND v.deleted_at IS NULL AND c.deleted_at IS NULL
     ORDER BY v.updated_at DESC`,
    [plate],
  );
  return row && { ...row, vehicles: await loadVehicles(db, row.id) };
}

type SearchRow = CustomerRow & {
  vehicleId: string | null;
  plate: string | null;
  lastType: ServiceType | null;
  lastDate: IsoDate | null;
};

/** Matches name, plate and phone. SQLite cannot compare Turkish letters, so this filters here. */
export async function searchCustomers(db: Database, query: string): Promise<CustomerSummary[]> {
  // With MAX, SQLite takes the other columns of the group from the row that holds the maximum.
  const rows = await db.all<SearchRow>(
    `SELECT c.id, c.name, c.phone, v.id AS vehicleId, v.plate,
            last.type AS lastType, last.date AS lastDate
     FROM customers c
     LEFT JOIN vehicles v ON v.customer_id = c.id AND v.deleted_at IS NULL
     LEFT JOIN (
       SELECT sv.customer_id, s.type, s.service_date AS date, MAX(s.service_date || s.created_at)
       FROM services s JOIN vehicles sv ON sv.id = s.vehicle_id
       WHERE s.deleted_at IS NULL AND sv.deleted_at IS NULL
       GROUP BY sv.customer_id
     ) last ON last.customer_id = c.id
     WHERE c.deleted_at IS NULL
     ORDER BY v.created_at, v.plate`,
  );
  const customers = new Map<string, CustomerSummary>();
  for (const { id, name, phone, vehicleId, plate, lastType, lastDate } of rows) {
    const lastService = lastType && lastDate ? { type: lastType, date: lastDate } : null;
    const customer = customers.get(id) ?? { id, name, phone, vehicles: [], lastService };
    customers.set(id, customer);
    if (vehicleId && plate) customer.vehicles.push({ id: vehicleId, plate });
  }

  const text = foldText(query.trim());
  const plate = normalizePlate(query);
  const digits = /[a-z]/.test(text) ? '' : query.replace(/\D/g, '').replace(/^0+/, '');
  const matches = [...customers.values()].filter(
    (customer) =>
      text === '' ||
      foldText(customer.name).includes(text) ||
      (plate !== '' && customer.vehicles.some((vehicle) => vehicle.plate.includes(plate))) ||
      (digits !== '' && customer.phone.includes(digits)),
  );
  return matches.sort((a, b) => foldText(a.name).localeCompare(foldText(b.name)));
}

type ServiceRow = Omit<ServiceRecord, 'reminder'> & {
  vehicleId: string;
  reminderId: string | null;
  reminderDate: IsoDate | null;
  status: ReminderStatus | null;
};

function toServiceRecord(row: ServiceRow): ServiceRecord {
  const { id, type, serviceDate, km, note, reminderId, reminderDate, status } = row;
  const reminder =
    reminderId && reminderDate && status ? { id: reminderId, date: reminderDate, status } : null;
  return { id, type, serviceDate, km, note, reminder };
}

export async function getCustomerDetail(db: Database, id: string): Promise<CustomerDetail | null> {
  const customer = await db.first<CustomerRow>(
    'SELECT id, name, phone FROM customers WHERE id = ? AND deleted_at IS NULL',
    [id],
  );
  if (!customer) return null;

  const services = await db.all<ServiceRow>(
    `SELECT s.id, s.vehicle_id AS vehicleId, s.type, s.service_date AS serviceDate, s.km, s.note,
            r.id AS reminderId, r.reminder_date AS reminderDate, r.status
     FROM services s
     JOIN vehicles v ON v.id = s.vehicle_id
     LEFT JOIN reminders r ON r.service_id = s.id AND r.deleted_at IS NULL
     WHERE v.customer_id = ? AND s.deleted_at IS NULL AND v.deleted_at IS NULL
     ORDER BY s.service_date DESC, s.created_at DESC`,
    [id],
  );
  const vehicles = await loadVehicles(db, id);
  return {
    ...customer,
    vehicles: vehicles.map((vehicle) => ({
      ...vehicle,
      services: services.filter((row) => row.vehicleId === vehicle.id).map(toServiceRecord),
    })),
  };
}

export type CustomerUpdate = { name: string; phone: string; vehicles: Vehicle[] };

export async function updateCustomer(
  db: Database,
  id: string,
  update: CustomerUpdate,
  now = new Date(),
): Promise<void> {
  const timestamp = now.toISOString();
  await db.transaction(async (tx) => {
    const phoneOwner = await findCustomerByPhone(tx, update.phone);
    if (phoneOwner && phoneOwner.id !== id) {
      throw new Error(`Bu telefon ${phoneOwner.name} adına kayıtlı.`);
    }
    await tx.run('UPDATE customers SET name = ?, phone = ?, updated_at = ? WHERE id = ?', [
      update.name,
      update.phone,
      timestamp,
      id,
    ]);

    for (const vehicle of update.vehicles) {
      await tx.run(
        'UPDATE vehicles SET plate = ?, updated_at = ? WHERE id = ? AND customer_id = ?',
        [vehicle.plate, timestamp, vehicle.id, id],
      );
    }
    // Checked after all writes, so two plates of the same customer can be swapped.
    for (const { plate } of update.vehicles) {
      const row = await tx.first<{ total: number }>(
        'SELECT COUNT(*) AS total FROM vehicles WHERE plate = ? AND deleted_at IS NULL',
        [plate],
      );
      if (row && row.total > 1) throw new Error(`${formatPlate(plate)} plakası zaten kayıtlı.`);
    }
  });
}

async function softDeleteVehicles(
  tx: Database,
  column: 'id' | 'customer_id',
  value: string,
  timestamp: string,
): Promise<void> {
  const vehicles = `SELECT id FROM vehicles WHERE ${column} = ?`;
  const services = `SELECT id FROM services WHERE vehicle_id IN (${vehicles})`;
  const params = [timestamp, timestamp, value];
  await tx.run(
    `UPDATE reminders SET deleted_at = ?, updated_at = ?
     WHERE service_id IN (${services}) AND deleted_at IS NULL`,
    params,
  );
  await tx.run(
    `UPDATE services SET deleted_at = ?, updated_at = ?
     WHERE vehicle_id IN (${vehicles}) AND deleted_at IS NULL`,
    params,
  );
  await tx.run(
    `UPDATE vehicles SET deleted_at = ?, updated_at = ?
     WHERE ${column} = ? AND deleted_at IS NULL`,
    params,
  );
}

export async function deleteVehicle(db: Database, id: string, now = new Date()): Promise<void> {
  await db.transaction((tx) => softDeleteVehicles(tx, 'id', id, now.toISOString()));
}

export async function deleteCustomer(db: Database, id: string, now = new Date()): Promise<void> {
  const timestamp = now.toISOString();
  await db.transaction(async (tx) => {
    await softDeleteVehicles(tx, 'customer_id', id, timestamp);
    await tx.run('UPDATE customers SET deleted_at = ?, updated_at = ? WHERE id = ?', [
      timestamp,
      timestamp,
      id,
    ]);
  });
}
