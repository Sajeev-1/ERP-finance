import { Outlet, useLocation } from 'react-router';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useUiStore } from '@/stores/ui.store';
import { AccountMenu } from './account-menu';
import { CommandMenu } from './command-menu';
import { Logo } from './logo';
import { SearchTrigger, Sidebar, SidebarNav } from './sidebar';
import { Topbar } from './topbar';

/**
 * App shell: the sidebar sits on the tinted shell colour and the page lives in an
 * inset, rounded panel. The panel scrolls; the glass top bar stays pinned above it.
 */
export function AppLayout() {
  const { mobileNavOpen, setMobileNav } = useUiStore();
  const { pathname } = useLocation();
  return (
    <div className="app-shell flex h-svh overflow-hidden bg-sidebar">
      <Sidebar />
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNav}>
        <SheetContent side="left" className="w-72 gap-0 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground">
          <SheetTitle className="flex h-16 items-center px-5 text-sidebar-foreground">
            <Logo />
          </SheetTitle>
          <div className="px-3 pb-3">
            {/* The sheet closes first so only one dialog is open at a time. */}
            <SearchTrigger onOpen={() => setMobileNav(false)} />
          </div>
          <div className="min-h-0 flex-1">
            <SidebarNav onNavigate={() => setMobileNav(false)} />
          </div>
          <div className="border-t border-sidebar-border p-3">
            <AccountMenu variant="card" />
          </div>
        </SheetContent>
      </Sheet>
      <div className="app-panel flex min-w-0 flex-1 flex-col lg:py-2 lg:pr-2">
        <div id="main" className="relative flex min-h-0 flex-1 flex-col overflow-y-auto bg-background lg:rounded-2xl lg:border lg:border-sidebar-border lg:shadow-card">
          <Topbar />
          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {/* Keyed by path so each page fades in on navigation. */}
            <div key={pathname} className="mx-auto max-w-[1400px] animate-in duration-300 fade-in-0 slide-in-from-bottom-1">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
      <CommandMenu />
    </div>
  );
}
