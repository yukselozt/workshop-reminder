export type SqlValue = string | number | null;

/** The part of expo-sqlite that is used here. Tests provide the same shape on top of Node. */
export interface SqlDriver {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: SqlValue[]): Promise<unknown>;
  getAllAsync<T>(sql: string, params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params: SqlValue[]): Promise<T | null>;
}

export interface Database {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<void>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  first<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  /** Inside the task use only the database passed to it; the outer one would wait forever. */
  transaction<T>(task: (tx: Database) => Promise<T>): Promise<T>;
}

/**
 * Runs every call one after another. All callers share a single connection, so without the
 * queue a background sync could write into the middle of a transaction that is rolled back.
 */
export function createDatabase(driver: SqlDriver): Database {
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task);
    queue = result.catch(() => undefined);
    return result;
  };

  const direct: Database = {
    exec: (sql) => driver.execAsync(sql),
    run: async (sql, params = []) => {
      await driver.runAsync(sql, params);
    },
    all: (sql, params = []) => driver.getAllAsync(sql, params),
    first: (sql, params = []) => driver.getFirstAsync(sql, params),
    transaction: (task) => task(direct),
  };

  return {
    exec: (sql) => enqueue(() => direct.exec(sql)),
    run: (sql, params) => enqueue(() => direct.run(sql, params)),
    all: (sql, params) => enqueue(() => direct.all(sql, params)),
    first: (sql, params) => enqueue(() => direct.first(sql, params)),
    transaction: (task) =>
      enqueue(async () => {
        await driver.execAsync('BEGIN IMMEDIATE');
        try {
          const result = await task(direct);
          await driver.execAsync('COMMIT');
          return result;
        } catch (error) {
          await driver.execAsync('ROLLBACK').catch(() => undefined);
          throw error;
        }
      }),
  };
}
