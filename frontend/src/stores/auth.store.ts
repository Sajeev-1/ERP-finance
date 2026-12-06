import { create } from 'zustand';
import type { Profile } from '@/types/api';

/** `unavailable`: the session could not be checked (server unreachable or rate-limited), so it is not known to be gone. */
type Status = 'booting' | 'authenticated' | 'anonymous' | 'unavailable';

interface AuthState {
  status: Status;
  /** Short-lived access token — kept in memory only (never localStorage). */
  accessToken: string | null;
  user: Profile | null;
  bootError: string | null;
  setSession: (accessToken: string, user: Profile) => void;
  setToken: (accessToken: string) => void;
  setUser: (user: Profile) => void;
  clear: () => void;
  setBooting: () => void;
  setUnavailable: (message: string) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'booting',
  accessToken: null,
  user: null,
  bootError: null,
  setSession: (accessToken, user) => set({ status: 'authenticated', accessToken, user, bootError: null }),
  setToken: (accessToken) => set({ accessToken }),
  setUser: (user) => set({ user }),
  clear: () => set({ status: 'anonymous', accessToken: null, user: null, bootError: null }),
  setBooting: () => set({ status: 'booting', bootError: null }),
  setUnavailable: (message) => set({ status: 'unavailable', bootError: message }),
}));
