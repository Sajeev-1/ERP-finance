import { Bell, Building2, CheckCheck, Download, Menu, Moon, PanelLeft, Search, Sun, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useMarkAllRead, useMarkRead, useNotifications, useUnreadCount } from '@/features/notifications/api';
import { useAuth } from '@/hooks/use-auth';
import { useInstallPrompt, useOnline } from '@/hooks/use-pwa';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/ui.store';
import { AccountMenu } from './account-menu';
import { shortcutLabel } from './sidebar';

function NotificationsBell() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  // The API refuses everything except the password change until it is done.
  const active = !!user && !user.mustChangePassword;
  const unread = useUnreadCount(active);
  const list = useNotifications(1, false, active && open);
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const count = unread.data?.count ?? 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Notifications (${count} unread)`} className="relative rounded-full">
          <Bell />
          {count > 0 && (
            <span className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white ring-2 ring-background">{count > 9 ? '9+' : count}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[23rem] overflow-hidden p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <p className="font-display text-sm font-semibold">Notifications</p>
            <p className="text-xs text-muted-foreground">{count ? `${count} unread` : 'All caught up'}</p>
          </div>
          <Button variant="ghost" size="xs" onClick={() => markAll.mutate()} disabled={!count}>
            <CheckCheck /> Mark all read
          </Button>
        </div>
        <ul className="max-h-96 overflow-y-auto p-1.5">
          {list.data?.items.length ? (
            list.data.items.slice(0, 10).map((n) => (
              <li key={n._id}>
                <button
                  type="button"
                  className="flex w-full gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors hover:bg-muted"
                  onClick={() => {
                    if (!n.readAt) markRead.mutate(n._id);
                    setOpen(false);
                    if (n.link) navigate(n.link);
                  }}
                >
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-primary')} aria-label={n.readAt ? undefined : 'Unread'} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate text-sm', !n.readAt && 'font-medium')}>{n.title}</span>
                    <span className="line-clamp-2 text-xs text-muted-foreground">{n.message}</span>
                    <span className="mt-1 block text-[11px] text-muted-foreground/80">{formatDateTime(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li className="flex flex-col items-center gap-2 px-3 py-10 text-center text-sm text-muted-foreground">
              <Bell className="size-6 opacity-40" aria-hidden />
              You're all caught up
            </li>
          )}
        </ul>
        <div className="border-t p-2">
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link to="/notifications" onClick={() => setOpen(false)}>
              View all notifications
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function Topbar() {
  const { user } = useAuth();
  const { theme, toggleTheme, toggleSidebar, setMobileNav, setCommandOpen } = useUiStore();
  const { canInstall, install, isIos } = useInstallPrompt();
  const online = useOnline();
  const scope = user?.allBranches ? 'All branches' : user && user.branches.length > 1 ? `${user.branches.length} branches` : null;

  return (
    <header className="no-print sticky top-0 z-30 flex h-16 shrink-0 items-center gap-1.5 border-b border-border/60 bg-background/75 px-3 backdrop-blur-xl backdrop-saturate-150 sm:px-5">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open navigation">
        <Menu />
      </Button>
      <Button variant="ghost" size="icon" className="hidden text-muted-foreground lg:inline-flex" onClick={toggleSidebar} aria-label="Toggle sidebar">
        <PanelLeft />
      </Button>
      <div className="mx-1 hidden h-5 w-px bg-border lg:block" aria-hidden />
      <div className="min-w-0 flex-1">
        {user && (
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="hidden size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground sm:flex">
              <Building2 className="size-4" aria-hidden />
            </span>
            <span className="truncate font-medium">{user.branch?.name ?? ''}</span>
            {scope ? <span className="hidden shrink-0 rounded-full border bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline">{scope}</span> : null}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => setCommandOpen(true)}
        className="hidden h-9 w-64 items-center gap-2 rounded-lg border bg-card px-3 text-sm text-muted-foreground shadow-xs transition-colors outline-none hover:border-ring/40 hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/20 md:flex lg:hidden xl:flex dark:bg-foreground/[0.04]"
        aria-label="Search and jump to"
      >
        <Search className="size-4" aria-hidden />
        <span className="flex-1 text-left">Search or jump to…</span>
        <kbd className="rounded-md border bg-muted px-1.5 py-px font-sans text-[10px] font-medium">{shortcutLabel}</kbd>
      </button>
      <Button variant="ghost" size="icon" className="rounded-full md:hidden" onClick={() => setCommandOpen(true)} aria-label="Search">
        <Search />
      </Button>
      {!online && (
        <span className="flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 ring-1 ring-rose-600/15 ring-inset dark:bg-rose-400/10 dark:text-rose-300">
          <WifiOff className="size-3.5" aria-hidden /> Offline
        </span>
      )}
      {canInstall && (
        <Button variant="outline" size="sm" onClick={() => void install()} className="hidden sm:inline-flex">
          <Download /> Install app
        </Button>
      )}
      {isIos && !canInstall && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="How to install">
              <Download />
            </Button>
          </TooltipTrigger>
          <TooltipContent>On iPhone/iPad: Share → Add to Home Screen</TooltipContent>
        </Tooltip>
      )}
      <Button variant="ghost" size="icon" className="rounded-full" onClick={toggleTheme} aria-label="Toggle dark mode">
        {theme === 'dark' ? <Sun /> : <Moon />}
      </Button>
      <NotificationsBell />
      <div className="lg:hidden">
        <AccountMenu variant="compact" />
      </div>
    </header>
  );
}
