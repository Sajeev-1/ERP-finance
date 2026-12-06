import type { ReactNode } from 'react';
import { useCan, useCanAny } from '@/hooks/use-auth';
import type { Permission } from '@/types/permissions';

/** Hides UI the user cannot use. Security is enforced by the API; this is UX only. */
export function Can({ perform, any, children, fallback = null }: { perform?: Permission | Permission[]; any?: Permission[]; children: ReactNode; fallback?: ReactNode }) {
  const all = useCan(...(perform ? (Array.isArray(perform) ? perform : [perform]) : []));
  const some = useCanAny(...(any ?? []));
  const allowed = (perform ? all : true) && (any ? some : true);
  return <>{allowed ? children : fallback}</>;
}
