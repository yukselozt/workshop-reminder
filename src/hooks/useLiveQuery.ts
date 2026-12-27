import { useEffect, useState, useSyncExternalStore, type DependencyList } from 'react';

import { getDataVersion, subscribeToChanges } from '@/data/changes';
import { getDatabase } from '@/data/connection';
import type { Database } from '@/data/database';

type QueryState<T> = {
  /** Undefined until the first result arrives. Kept while the query runs again. */
  data: T | undefined;
  error: unknown;
};

/** Runs the query again after every data change and when the app returns to the foreground. */
export function useLiveQuery<T>(
  query: (db: Database) => Promise<T>,
  deps: DependencyList,
): QueryState<T> {
  const version = useSyncExternalStore(subscribeToChanges, getDataVersion);
  const [state, setState] = useState<QueryState<T>>({ data: undefined, error: null });

  useEffect(() => {
    let active = true;
    getDatabase()
      .then(query)
      .then(
        (data) => {
          if (active) setState({ data, error: null });
        },
        (error: unknown) => {
          if (active) setState((previous) => ({ data: previous.data, error }));
        },
      );
    return () => {
      active = false;
    };
    // The query is recreated on every render; `deps` says when its result can differ.
  }, [version, ...deps]);

  return state;
}
