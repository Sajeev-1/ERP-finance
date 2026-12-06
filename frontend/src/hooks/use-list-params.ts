import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Keeps list state (page, sort, search, filters) in the URL so lists are
 * shareable and survive reloads. Values are plain strings.
 */
export function useListParams(defaults: Record<string, string> = {}) {
  const [params, setParams] = useSearchParams();
  const values = useMemo(() => {
    const v: Record<string, string> = { page: '1', limit: '20', ...defaults };
    params.forEach((value, key) => (v[key] = value));
    return v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const set = useCallback(
    (patch: Record<string, string | number | null | undefined>, resetPage = true) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            // A filter with a default keeps an explicit empty value so "All" does not snap back to the default.
            if (v === null || v === undefined || v === '') {
              if (k in defaults) next.set(k, '');
              else next.delete(k);
            } else next.set(k, String(v));
          }
          if (resetPage && !('page' in patch)) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setParams],
  );

  return { values, set, page: Number(values.page) || 1, limit: Number(values.limit) || 20 };
}
