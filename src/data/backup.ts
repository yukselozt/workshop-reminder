import { isIsoDate } from '../domain/dates';
import { REMINDER_STATUSES, SERVICE_TYPES } from '../domain/types';
import type { Database, SqlValue } from './database';
import { isSettingKey } from './settings';

const FORMAT = 'workshop-reminder-backup';
const VERSION = 1;

type RowBase = {
  id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};
type CustomerRow = RowBase & { name: string; phone: string };
type VehicleRow = RowBase & { customer_id: string; plate: string };
type ServiceRow = RowBase & {
  vehicle_id: string;
  type: string;
  service_date: string;
  km: number | null;
  note: string | null;
};
type ReminderRow = RowBase & {
  service_id: string;
  reminder_date: string;
  status: string;
  apple_reminder_id: string | null;
  apple_sync_key: string | null;
};
type SettingRow = { key: string; value: string; updated_at: string };

export type Backup = {
  format: typeof FORMAT;
  version: typeof VERSION;
  exportedAt: string;
  customers: CustomerRow[];
  vehicles: VehicleRow[];
  services: ServiceRow[];
  reminders: ReminderRow[];
  settings: SettingRow[];
};

const BASE_COLUMNS = ['id', 'created_at', 'updated_at', 'deleted_at'];
const COLUMNS = {
  customers: [...BASE_COLUMNS, 'name', 'phone'],
  vehicles: [...BASE_COLUMNS, 'customer_id', 'plate'],
  services: [...BASE_COLUMNS, 'vehicle_id', 'type', 'service_date', 'km', 'note'],
  reminders: [
    ...BASE_COLUMNS,
    'service_id',
    'reminder_date',
    'status',
    'apple_reminder_id',
    'apple_sync_key',
  ],
};
type Table = keyof typeof COLUMNS;

/** Deleted rows are included, otherwise a restore could bring deleted customers back. */
export async function createBackup(db: Database, now = new Date()): Promise<Backup> {
  return db.transaction(async (tx) => {
    const read = <T>(table: Table) =>
      tx.all<T>(`SELECT ${COLUMNS[table].join(', ')} FROM ${table} ORDER BY created_at, id`);
    const settings = await tx.all<SettingRow>('SELECT key, value, updated_at FROM settings');
    return {
      format: FORMAT,
      version: VERSION,
      exportedAt: now.toISOString(),
      customers: await read<CustomerRow>('customers'),
      vehicles: await read<VehicleRow>('vehicles'),
      services: await read<ServiceRow>('services'),
      reminders: await read<ReminderRow>('reminders'),
      settings: settings.filter(({ key }) => isSettingKey(key)),
    };
  });
}

type UnknownRow = Record<string, unknown>;

const NOT_A_BACKUP = 'Bu dosya bir yedek dosyası değil.';
const DAMAGED = 'Yedek dosyası bozuk veya eksik.';

const isText = (value: unknown): value is string => typeof value === 'string';
const isTextOrNull = (value: unknown) => value === null || isText(value);
const isTimestamp = (value: unknown) => isText(value) && !Number.isNaN(Date.parse(value));
const isObject = (value: unknown): value is UnknownRow =>
  typeof value === 'object' && value !== null;
const isJson = (value: string) => {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
};

function checkRows(rows: unknown, isValid: (row: UnknownRow) => boolean): UnknownRow[] {
  if (!Array.isArray(rows) || !rows.every((row) => isObject(row) && isValid(row))) {
    throw new Error(DAMAGED);
  }
  return rows;
}

/** Checks everything before a single row is written, so a damaged file changes nothing. */
export function parseBackup(text: string): Backup {
  const data: unknown = isJson(text) ? JSON.parse(text) : null;
  if (!isObject(data) || data.format !== FORMAT) throw new Error(NOT_A_BACKUP);
  if (data.version !== VERSION) {
    throw new Error('Bu yedek uygulamanın daha yeni bir sürümüyle alınmış. Uygulamayı güncelle.');
  }
  if (!isTimestamp(data.exportedAt)) throw new Error(DAMAGED);

  const isRow = (row: UnknownRow) =>
    isText(row.id) &&
    isTimestamp(row.created_at) &&
    isTimestamp(row.updated_at) &&
    (row.deleted_at === null || isTimestamp(row.deleted_at));
  const idsOf = (rows: UnknownRow[]) => new Set(rows.map((row) => row.id));

  const customerIds = idsOf(
    checkRows(data.customers, (row) => isRow(row) && isText(row.name) && isText(row.phone)),
  );
  const vehicleIds = idsOf(
    checkRows(
      data.vehicles,
      (row) => isRow(row) && isText(row.plate) && customerIds.has(row.customer_id),
    ),
  );
  const serviceIds = idsOf(
    checkRows(
      data.services,
      (row) =>
        isRow(row) &&
        vehicleIds.has(row.vehicle_id) &&
        SERVICE_TYPES.some((type) => type === row.type) &&
        isIsoDate(row.service_date) &&
        (row.km === null || Number.isInteger(row.km)) &&
        isTextOrNull(row.note),
    ),
  );
  checkRows(
    data.reminders,
    (row) =>
      isRow(row) &&
      serviceIds.has(row.service_id) &&
      REMINDER_STATUSES.some((status) => status === row.status) &&
      isIsoDate(row.reminder_date) &&
      isTextOrNull(row.apple_reminder_id) &&
      isTextOrNull(row.apple_sync_key),
  );
  checkRows(
    data.settings,
    (row) =>
      isText(row.key) && isText(row.value) && isJson(row.value) && isTimestamp(row.updated_at),
  );
  return data as Backup;
}

/** Inserts the row, or updates the existing one when the backup holds the newer version. */
async function mergeRow(
  tx: Database,
  table: Table,
  row: RowBase,
  keepOnUpdate: readonly string[] = [],
): Promise<void> {
  const columns = COLUMNS[table];
  const updates = columns
    .filter((column) => column !== 'id' && !keepOnUpdate.includes(column))
    .map((column) => `${column} = excluded.${column}`);
  const values: Record<string, SqlValue> = { ...row };
  await tx.run(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})
     ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}
     WHERE excluded.updated_at > ${table}.updated_at`,
    columns.map((column) => values[column] ?? null),
  );
}

/**
 * Maps ids in the backup to ids on this phone. They only differ for a customer or vehicle
 * that was typed in again before the restore: same phone number or plate, but a new id.
 */
async function mapIds<T extends RowBase>(
  tx: Database,
  table: 'customers' | 'vehicles',
  rows: readonly T[],
  naturalKey: 'phone' | 'plate',
  readKey: (row: T) => string,
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const row of rows) {
    const known = await tx.first(`SELECT id FROM ${table} WHERE id = ?`, [row.id]);
    const twin =
      known || row.deleted_at
        ? null
        : await tx.first<{ id: string }>(
            `SELECT id FROM ${table} WHERE ${naturalKey} = ? AND deleted_at IS NULL`,
            [readKey(row)],
          );
    ids.set(row.id, twin?.id ?? row.id);
  }
  return ids;
}

export type RestoreSummary = { customers: number; services: number };

export async function restoreBackup(db: Database, backup: Backup): Promise<RestoreSummary> {
  return db.transaction(async (tx) => {
    const customerIds = await mapIds(
      tx,
      'customers',
      backup.customers,
      'phone',
      (row) => row.phone,
    );
    for (const row of backup.customers) {
      if (customerIds.get(row.id) === row.id) await mergeRow(tx, 'customers', row);
    }

    const vehicleIds = await mapIds(tx, 'vehicles', backup.vehicles, 'plate', (row) => row.plate);
    for (const row of backup.vehicles) {
      if (vehicleIds.get(row.id) !== row.id) continue;
      const vehicle: VehicleRow = {
        ...row,
        customer_id: customerIds.get(row.customer_id) ?? row.customer_id,
      };
      await mergeRow(tx, 'vehicles', vehicle);
    }

    for (const row of backup.services) {
      const service: ServiceRow = {
        ...row,
        vehicle_id: vehicleIds.get(row.vehicle_id) ?? row.vehicle_id,
      };
      await mergeRow(tx, 'services', service);
    }
    for (const row of backup.reminders) {
      await mergeRow(tx, 'reminders', row, ['apple_reminder_id', 'apple_sync_key']);
    }

    const settings = backup.settings.filter(({ key }) => isSettingKey(key));
    // The file itself proves that a backup existed at the moment it was written.
    settings.push({
      key: 'lastBackupAt',
      value: JSON.stringify(backup.exportedAt),
      updated_at: backup.exportedAt,
    });
    for (const { key, value, updated_at } of settings) {
      await tx.run(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
         WHERE excluded.updated_at > settings.updated_at`,
        [key, value, updated_at],
      );
    }

    const isActive = (row: RowBase) => row.deleted_at === null;
    return {
      customers: backup.customers.filter(isActive).length,
      services: backup.services.filter(isActive).length,
    };
  });
}

export async function deleteAllData(db: Database): Promise<void> {
  await db.transaction(async (tx) => {
    for (const table of ['reminders', 'services', 'vehicles', 'customers', 'settings']) {
      await tx.run(`DELETE FROM ${table}`);
    }
  });
}
