import { ChevronsUpDown, KeyRound, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { logout } from '@/features/auth/session';
import { useAuth } from '@/hooks/use-auth';
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/ui.store';

export function UserAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <Avatar className={cn('size-8', className)}>
      <AvatarFallback className="bg-hero text-xs font-semibold text-white">{initials(name)}</AvatarFallback>
    </Avatar>
  );
}

/**
 * Account menu. `card` is the sidebar footer (name and role visible);
 * `compact` is the avatar-only button used in the top bar on small screens.
 */
export function AccountMenu({ variant = 'compact', collapsed = false }: { variant?: 'card' | 'compact'; collapsed?: boolean }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useUiStore();
  const name = user?.fullName ?? '?';
  const role = user?.roles.map((r) => r.name).join(', ') ?? '';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variant === 'card' ? (
          <button
            type="button"
            aria-label="Account menu"
            className={cn(
              'flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition-colors outline-none hover:bg-sidebar-accent hover:shadow-card focus-visible:ring-4 focus-visible:ring-ring/20 data-[state=open]:bg-sidebar-accent data-[state=open]:shadow-card',
              collapsed && 'justify-center',
            )}
          >
            <UserAvatar name={name} />
            {!collapsed && (
              <>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-sm font-medium text-foreground">{name}</span>
                  <span className="block truncate text-xs text-sidebar-muted">{role}</span>
                </span>
                <ChevronsUpDown className="size-4 shrink-0 text-sidebar-muted" aria-hidden />
              </>
            )}
          </button>
        ) : (
          <Button variant="ghost" size="icon" className="rounded-full" aria-label="Account menu">
            <UserAvatar name={name} />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={variant === 'card' ? 'start' : 'end'} side={variant === 'card' ? 'top' : 'bottom'} className="w-64">
        <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
          <UserAvatar name={name} className="size-9" />
          <span className="min-w-0">
            <span className="block truncate">{name}</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">{user?.email}</span>
          </span>
        </DropdownMenuLabel>
        {role ? <p className="px-2 pb-2 text-xs text-muted-foreground">{role}</p> : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={toggleTheme}>
          {theme === 'dark' ? <Sun /> : <Moon />} {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/change-password')}>
          <KeyRound /> Change password
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() =>
            void logout(true).then(() => {
              toast.success('Signed out of all devices');
              navigate('/login');
            })
          }
        >
          <Monitor /> Sign out everywhere
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => void logout().then(() => navigate('/login'))}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
