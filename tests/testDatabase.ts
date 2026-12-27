/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';

import { createDatabase, type Database, type SqlDriver } from '@/data/database';
import { migrate } from '@/data/schema';
import { createService, type NewService } from '@/data/services';

/** A real SQLite database in memory, behind the same interface as expo-sqlite. */
export async function openTestDatabase(): Promise<Database> {
  const sqlite = new DatabaseSync(':memory:');
  const driver: SqlDriver = {
    execAsync: async (sql) => sqlite.exec(sql),
    runAsync: async (sql, params) => sqlite.prepare(sql).run(...params),
    getAllAsync: async <T>(sql: string, params: (string | number | null)[]) =>
      sqlite
        .prepare(sql)
        .all(...params)
        .map((row) => ({ ...row })) as T[],
    getFirstAsync: async <T>(sql: string, params: (string | number | null)[]) => {
      const row = sqlite.prepare(sql).get(...params);
      return row ? ({ ...row } as T) : null;
    },
  };
  const db = createDatabase(driver);
  await migrate(db);
  return db;
}

export function newService(overrides: Partial<NewService> = {}): NewService {
  return {
    phone: '+905321234567',
    name: 'Ahmet Yılmaz',
    plate: '34ABC123',
    type: 'oil',
    serviceDate: '2026-12-27',
    km: null,
    note: null,
    reminderDate: '2027-12-27',
    answeredReminderId: null,
    ownerResolution: null,
    ...overrides,
  };
}

let clock = Date.UTC(2026, 11, 1);

/** Records are one second apart: the order must not depend on how fast the test runs. */
function nextTimestamp(): Date {
  clock += 1000;
  return new Date(clock);
}

export const addService = (
  db: Database,
  overrides: Partial<NewService> = {},
  now = nextTimestamp(),
) => createService(db, newService(overrides), now);
