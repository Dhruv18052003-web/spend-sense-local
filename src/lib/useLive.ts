import { liveQuery } from "dexie";
import { useEffect, useState, type DependencyList } from "react";

/**
 * Runs a database query and re-runs it whenever the data it read changes.
 * `loading` is true until the first result arrives.
 */
export function useLive<T>(query: () => Promise<T> | T, deps: DependencyList): { value: T | undefined; loading: boolean; error: unknown } {
  const [state, setState] = useState<{ value: T | undefined; loading: boolean; error: unknown }>({
    value: undefined,
    loading: true,
    error: undefined,
  });

  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: (value) => setState({ value, loading: false, error: undefined }),
      error: (error: unknown) => setState({ value: undefined, loading: false, error }),
    });
    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return state;
}
