import type { Database } from './database';

/** Append only: a released migration must never change. */
const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE customers (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE TABLE vehicles (
    id TEXT PRIMARY KEY NOT NULL,
    customer_id TEXT NOT NULL REFERENCES customers (id),
    plate TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE TABLE services (
    id TEXT PRIMARY KEY NOT NULL,
    vehicle_id TEXT NOT NULL REFERENCES vehicles (id),
    type TEXT NOT NULL,
    service_date TEXT NOT NULL,
    km INTEGER,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE TABLE reminders (
    id TEXT PRIMARY KEY NOT NULL,
    service_id TEXT NOT NULL REFERENCES services (id),
    reminder_date TEXT NOT NULL,
    status TEXT NOT NULL,
    apple_reminder_id TEXT,
    apple_sync_key TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX customers_phone ON customers (phone);
  CREATE INDEX vehicles_plate ON vehicles (plate);
  CREATE INDEX vehicles_customer ON vehicles (customer_id);
  CREATE INDEX services_vehicle ON services (vehicle_id);
  CREATE INDEX reminders_service ON reminders (service_id);
  CREATE INDEX reminders_status_date ON reminders (status, reminder_date);
  `,
];

export async function migrate(db: Database): Promise<void> {
  await db.exec('PRAGMA journal_mode = WAL');
  await db.exec('PRAGMA foreign_keys = ON');
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current > MIGRATIONS.length) {
    throw new Error('Kayıtlar uygulamanın daha yeni bir sürümüyle oluşturulmuş.');
  }
  for (let version = current; version < MIGRATIONS.length; version += 1) {
    await db.transaction(async (tx) => {
      await tx.exec(MIGRATIONS[version]);
      await tx.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
