import { Search } from 'lucide-react';
import { NavLink } from 'react-router';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/ui.store';
import { AccountMenu } from './account-menu';
import { Logo } from './logo';
import { visibleNav, type NavItem } from './nav';

/** ⌘K on Apple devices, Ctrl K elsewhere. */
export const shortcutLabel = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';

function NavEntry({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate?: () => void }) {
  const link = (
    <NavLink
      to={item.to}
      end={item.to === '/' || item.to === '/loans' || item.to === '/collections'}
      onClick={onNavigate}
      aria-label={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'group/nav flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-sidebar-foreground/85 transition-all outline-none hover:bg-foreground/[0.04] hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/20 dark:hover:bg-foreground/[0.06]',
          isActive && !item.comingSoon && 'bg-sidebar-accent font-medium text-foreground shadow-card ring-1 ring-sidebar-border hover:bg-sidebar-accent',
          item.comingSoon && 'text-sidebar-muted',
          collapsed && 'justify-center px-0',
        )
      }
    >
      {({ isActive }) => (
        <>
          <item.icon className={cn('size-[18px] shrink-0 transition-colors', isActive && !item.comingSoon ? 'text-primary' : 'text-sidebar-muted group-hover/nav:text-foreground')} aria-hidden />
          {!collapsed && <span className="truncate">{item.label}</span>}
          {!collapsed && item.comingSoon && <span className="ml-auto rounded-full bg-foreground/[0.06] px-1.5 py-px text-[10px] font-medium text-sidebar-muted">Soon</span>}
        </>
      )}
    </NavLink>
  );
  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

export function SidebarNav({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const { user } = useAuth();
  const groups = visibleNav(user?.permissions ?? []);
  return (
    <ScrollArea className="h-full">
      <nav aria-label="Main navigation" className={cn('space-y-5 py-2', collapsed ? 'px-3' : 'px-3')}>
        {groups.map((group) => (
          <div key={group.label}>
            {collapsed ? <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border first:hidden" aria-hidden /> : <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-sidebar-muted uppercase">{group.label}</p>}
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavEntry item={item} collapsed={collapsed} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </ScrollArea>
  );
}

export function SearchTrigger({ collapsed = false, className, onOpen }: { collapsed?: boolean; className?: string; onOpen?: () => void }) {
  const open = useUiStore((s) => s.setCommandOpen);
  return (
    <button
      type="button"
      onClick={() => {
        onOpen?.();
        open(true);
      }}
      aria-label="Search and jump to"
      className={cn(
        'flex h-9 w-full items-center gap-2 rounded-lg border bg-card px-2.5 text-sm text-muted-foreground shadow-xs transition-colors outline-none hover:border-ring/40 hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/20 dark:bg-foreground/[0.04]',
        collapsed && 'justify-center px-0',
        className,
      )}
    >
      <Search className="size-4 shrink-0" aria-hidden />
      {!collapsed && (
        <>
          <span className="flex-1 text-left">Search…</span>
          <kbd className="rounded-md border bg-muted px-1.5 py-px font-sans text-[10px] font-medium">{shortcutLabel}</kbd>
        </>
      )}
    </button>
  );
}

export function Sidebar() {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  return (
    <aside className={cn('no-print hidden shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex', collapsed ? 'w-[4.5rem]' : 'w-64')}>
      <div className={cn('flex h-16 items-center px-5', collapsed && 'justify-center px-0')}>
        <Logo collapsed={collapsed} />
      </div>
      <div className={cn('px-3 pb-3', collapsed && 'px-4')}>
        <SearchTrigger collapsed={collapsed} />
      </div>
      <div className="min-h-0 flex-1">
        <SidebarNav collapsed={collapsed} />
      </div>
      <div className="border-t border-sidebar-border p-3">
        <AccountMenu variant="card" collapsed={collapsed} />
      </div>
    </aside>
  );
}
