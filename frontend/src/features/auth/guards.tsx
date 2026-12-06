import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { ErrorState, Spinner } from '@/components/common/states';
import { LogoMark } from '@/components/layout/logo';
import { useAuthStore } from '@/stores/auth.store';
import { bootstrapSession } from './session';
import { useAuth, useCan } from '@/hooks/use-auth';
import type { Permission } from '@/types/permissions';
import { ForbiddenPage } from '@/features/misc/pages';

/** Requires a session; forces the first-login password change. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const bootError = useAuthStore((s) => s.bootError);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const expired = () => {
      toast.error('Your session has expired. Please sign in again.');
      navigate('/login', { replace: true, state: { from: location.pathname } });
    };
    const mustChange = () => navigate('/change-password', { replace: true });
    window.addEventListener('erp:session-expired', expired);
    window.addEventListener('erp:password-change-required', mustChange);
    return () => {
      window.removeEventListener('erp:session-expired', expired);
      window.removeEventListener('erp:password-change-required', mustChange);
    };
  }, [navigate, location.pathname]);

  if (status === 'booting') {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-5 bg-background" aria-busy="true">
        <LogoMark className="size-12 animate-pulse" />
        <Spinner label="Restoring session…" className="py-0" />
      </div>
    );
  }
  if (status === 'unavailable') {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background px-4">
        <div className="w-full max-w-md">
          <ErrorState error={new Error(bootError ?? 'The server is not responding.')} onRetry={() => void bootstrapSession()} />
        </div>
      </div>
    );
  }
  if (status === 'anonymous' || !user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (user.mustChangePassword && location.pathname !== '/change-password') return <Navigate to="/change-password" replace />;
  return <>{children}</>;
}

export function RequirePermission({ permissions, children }: { permissions: Permission[]; children: ReactNode }) {
  const allowed = useCan(...permissions);
  return allowed ? <>{children}</> : <ForbiddenPage />;
}
