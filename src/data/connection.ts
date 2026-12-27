import { openDatabaseAsync } from 'expo-sqlite';

import { createDatabase, type Database } from './database';
import { migrate } from './schema';

let connection: Promise<Database> | null = null;

async function open(): Promise<Database> {
  const db = createDatabase(await openDatabaseAsync('workshop.db'));
  await migrate(db);
  return db;
}

export function getDatabase(): Promise<Database> {
  connection ??= open().catch((error: unknown) => {
    // Allow another attempt instead of failing until the app is restarted.
    connection = null;
    throw error;
  });
  return connection;
}
