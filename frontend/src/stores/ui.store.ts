import { create } from 'zustand';

type Theme = 'light' | 'dark';
const THEME_KEY = 'erp.theme';

function initialTheme(): Theme {
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function apply(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

// Paper is white: print with the light palette, then restore the chosen theme.
window.addEventListener('beforeprint', () => apply('light'));
window.addEventListener('afterprint', () => apply(useUiStore.getState().theme));

interface UiState {
  theme: Theme;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  commandOpen: boolean;
  toggleTheme: () => void;
  toggleSidebar: () => void;
  setMobileNav: (open: boolean) => void;
  setCommandOpen: (open: boolean) => void;
}

/** UI preferences only (theme, layout) — no business data is persisted. */
export const useUiStore = create<UiState>((set, get) => {
  const theme = initialTheme();
  apply(theme);
  return {
    theme,
    sidebarCollapsed: localStorage.getItem('erp.sidebar') === 'collapsed',
    mobileNavOpen: false,
    commandOpen: false,
    toggleTheme: () => {
      const next = get().theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem(THEME_KEY, next);
      apply(next);
      set({ theme: next });
    },
    toggleSidebar: () => {
      const next = !get().sidebarCollapsed;
      localStorage.setItem('erp.sidebar', next ? 'collapsed' : 'expanded');
      set({ sidebarCollapsed: next });
    },
    setMobileNav: (open) => set({ mobileNavOpen: open }),
    setCommandOpen: (open) => set({ commandOpen: open }),
  };
});
