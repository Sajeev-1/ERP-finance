import { queryClient } from '@/app/query-client';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiPost, http, refreshSession } from '@/lib/api/http';
import { useAuthStore } from '@/stores/auth.store';
import type { AuthResponse, Profile } from '@/types/api';

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('erp-auth') : null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Restores the session from the httpOnly refresh cookie when the app starts.
 * Transient failures are retried; if the server stays unreachable the app shows
 * a retry screen instead of pretending the user is signed out.
 */
export async function bootstrapSession(): Promise<void> {
  useAuthStore.getState().setBooting();
  for (let attempt = 0; ; attempt++) {
    try {
      await refreshSession();
      return;
    } catch (err) {
      if (attempt >= 2) {
        useAuthStore.getState().setUnavailable(errorMessage(err));
        return;
      }
      await sleep(1000 * 2 ** attempt);
    }
  }
}

export async function login(email: string, password: string): Promise<Profile> {
  const res = await apiPost<AuthResponse>('/auth/login', { email, password });
  useAuthStore.getState().setSession(res.accessToken, res.user);
  return res.user;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<Profile> {
  const res = await apiPost<AuthResponse>('/auth/change-password', { currentPassword, newPassword });
  useAuthStore.getState().setSession(res.accessToken, res.user);
  queryClient.clear();
  return res.user;
}

export async function reloadProfile(): Promise<void> {
  const user = await apiGet<Profile>('/auth/me');
  useAuthStore.getState().setUser(user);
}

/** Signs out locally and on the server; other open tabs follow via BroadcastChannel. */
export async function logout(everywhere = false): Promise<void> {
  try {
    await http.post(everywhere ? '/auth/logout-all' : '/auth/logout');
  } catch {
    // The local session is cleared regardless.
  }
  clearLocalSession();
  channel?.postMessage('logout');
}

export function clearLocalSession(): void {
  useAuthStore.getState().clear();
  queryClient.clear();
}

channel?.addEventListener('message', (e) => {
  if (e.data === 'logout') clearLocalSession();
});
