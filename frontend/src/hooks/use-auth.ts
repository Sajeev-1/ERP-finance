import { useAuthStore } from '@/stores/auth.store';
import type { Permission } from '@/types/permissions';

export function useAuth() {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  return { user, status };
}

/** True when the user holds ALL the given permissions (UI hint only — the API enforces). */
export function useCan(...permissions: Permission[]): boolean {
  const granted = useAuthStore((s) => s.user?.permissions);
  return !!granted && permissions.every((p) => granted.includes(p));
}

export function useCanAny(...permissions: Permission[]): boolean {
  const granted = useAuthStore((s) => s.user?.permissions);
  return !!granted && permissions.some((p) => granted.includes(p));
}
