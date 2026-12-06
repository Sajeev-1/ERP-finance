import { ArrowRight, ClipboardList, CornerDownLeft, FilePlus2, type LucideIcon, Moon, ScrollText, Search, Sun, UserPlus, Users, Wallet } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/ui.store';
import type { Permission } from '@/types/permissions';
import { visibleNav } from './nav';

interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  keywords?: string;
  run: () => void;
}

const ACTIONS: Array<{ label: string; to: string; icon: LucideIcon; permission: Permission; keywords: string }> = [
  { label: 'Register a customer', to: '/customers/new', icon: UserPlus, permission: 'customers.create', keywords: 'new customer kyc' },
  { label: 'New loan application', to: '/loans/applications/new', icon: FilePlus2, permission: 'loans.create', keywords: 'apply loan create' },
  { label: 'New journal voucher', to: '/accounting/journals/new', icon: ScrollText, permission: 'journals.create', keywords: 'jv journal entry' },
];

/** Search box results: free-text searches go to the matching list page with the text applied. */
const SEARCHES: Array<{ label: string; to: string; icon: LucideIcon; permission: Permission }> = [
  { label: 'customers', to: '/customers', icon: Users, permission: 'customers.read' },
  { label: 'loan accounts', to: '/loans', icon: Wallet, permission: 'loans.read' },
  { label: 'applications', to: '/loans/applications', icon: ClipboardList, permission: 'loans.read' },
];

const matches = (query: string, ...text: Array<string | undefined>) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = text.join(' ').toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
};

/** Global command palette: jump to any page, start common tasks, or search records. Opens with ⌘K / Ctrl+K. */
export function CommandMenu() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { commandOpen: open, setCommandOpen: setOpen, theme, toggleTheme } = useUiStore();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useUiStore.getState().commandOpen);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    const granted = user?.permissions ?? [];
    const go = (to: string) => () => {
      setOpen(false);
      navigate(to);
    };
    const list: Command[] = [];
    const text = query.trim();
    // Matching pages and actions first; free-text record searches after them.
    for (const a of ACTIONS) {
      if (granted.includes(a.permission) && matches(text, a.label, a.keywords)) list.push({ id: `action-${a.to}`, group: 'Quick actions', label: a.label, icon: a.icon, run: go(a.to) });
    }
    for (const group of visibleNav(granted)) {
      for (const item of group.items) {
        if (item.comingSoon || !matches(text, item.label, group.label, item.keywords)) continue;
        list.push({ id: `page-${item.to}`, group: 'Go to', label: item.label, hint: group.label, icon: item.icon, run: go(item.to) });
      }
    }
    if (text) {
      for (const s of SEARCHES) {
        if (granted.includes(s.permission)) list.push({ id: `search-${s.to}`, group: 'Search records', label: `Search ${s.label} for “${text}”`, icon: Search, run: go(`${s.to}?search=${encodeURIComponent(text)}`) });
      }
    }
    const themeLabel = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    if (matches(text, themeLabel, 'theme appearance dark light')) {
      list.push({ id: 'theme', group: 'Preferences', label: themeLabel, icon: theme === 'dark' ? Sun : Moon, run: () => toggleTheme() });
    }
    return list;
  }, [user, query, theme, navigate, setOpen, toggleTheme]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, commands.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      commands[active]?.run();
    }
  };

  let lastGroup = '';
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent showCloseButton={false} className="top-[15%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl" onKeyDown={onKeyDown}>
        <DialogTitle className="sr-only">Search and jump to</DialogTitle>
        <DialogDescription className="sr-only">Type to filter pages and actions. Use the arrow keys and Enter to choose.</DialogDescription>
        <div className="flex items-center gap-3 border-b px-4">
          <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages, actions, or a customer / loan number…"
            aria-label="Search and jump to"
            role="combobox"
            aria-expanded
            aria-controls="command-list"
            aria-activedescendant={commands[active] ? `cmd-${commands[active].id}` : undefined}
            className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
          />
          <kbd className="hidden rounded-md border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:block">Esc</kbd>
        </div>
        <div ref={listRef} id="command-list" role="listbox" aria-label="Results" className="max-h-[min(60vh,26rem)] overflow-y-auto p-2">
          {commands.length === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-muted-foreground">No matches for “{query}”</p>
          ) : (
            commands.map((c, i) => {
              const header = c.group !== lastGroup ? c.group : null;
              lastGroup = c.group;
              return (
                <div key={c.id}>
                  {header ? <p className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{header}</p> : null}
                  <div
                    id={`cmd-${c.id}`}
                    data-index={i}
                    role="option"
                    aria-selected={i === active}
                    onMouseMove={() => setActive(i)}
                    onClick={c.run}
                    className={cn('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm', i === active ? 'bg-accent text-accent-foreground' : 'text-foreground')}
                  >
                    <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-md border bg-card', i === active && 'border-transparent bg-primary text-primary-foreground')}>
                      <c.icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{c.label}</span>
                    {c.hint ? <span className="hidden text-xs text-muted-foreground sm:block">{c.hint}</span> : null}
                    {i === active ? <CornerDownLeft className="size-3.5 text-muted-foreground" aria-hidden /> : <ArrowRight className="size-3.5 opacity-0" aria-hidden />}
                  </div>
                </div>
              );
            })
          )}
        </div>
        <div className="flex items-center gap-4 border-t bg-muted/40 px-4 py-2 text-[11px] text-muted-foreground">
          <span>
            <kbd className="font-sans">↑↓</kbd> to navigate
          </span>
          <span>
            <kbd className="font-sans">↵</kbd> to open
          </span>
          <span className="ml-auto">Searches go to the list page with your text applied</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
