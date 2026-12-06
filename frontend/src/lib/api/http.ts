import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/stores/auth.store';
import type { AuthResponse, PageMeta, Paginated } from '@/types/api';
import { toApiError } from './errors';

export const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

/**
 * Axios instance. The access token lives in memory (Zustand); the refresh
 * token is an httpOnly cookie scoped to /api/v1/auth that JavaScript cannot
 * read. `X-Requested-With` is required by the server on cookie endpoints
 * (CSRF defence).
 */
export const http = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 30_000,
  headers: { 'X-Requested-With': 'XMLHttpRequest' },
});

http.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

let refreshing: Promise<AuthResponse | null> | null = null;

/**
 * Single-flight refresh: concurrent 401s wait for one refresh call.
 * Resolves `null` when the server says the session is gone (the local session is cleared).
 * Rejects on transient failures (rate limit, server error, offline) and leaves the session alone,
 * so a busy server never signs anyone out.
 */
export function refreshSession(): Promise<AuthResponse | null> {
  refreshing ??= axios
    .post<{ data: AuthResponse }>(`${API_BASE}/auth/refresh`, null, {
      withCredentials: true,
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
    .then((res) => {
      useAuthStore.getState().setSession(res.data.data.accessToken, res.data.data.user);
      return res.data.data;
    })
    .catch((err: unknown) => {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 400 || status === 401 || status === 403) {
        useAuthStore.getState().clear();
        return null;
      }
      throw toApiError(err);
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

http.interceptors.response.use(
  (res) => res,
  async (error) => {
    const config = error.config as RetriableConfig | undefined;
    const status = error.response?.status;
    const code = error.response?.data?.code as string | undefined;
    const isAuthCall = config?.url?.startsWith('/auth/login') || config?.url?.startsWith('/auth/refresh');
    if (status === 401 && config && !config._retried && !isAuthCall) {
      config._retried = true;
      let session: AuthResponse | null;
      try {
        session = await refreshSession();
      } catch (refreshError) {
        return Promise.reject(toApiError(refreshError));
      }
      if (session) return http(config);
      window.dispatchEvent(new CustomEvent('erp:session-expired'));
    }
    if (status === 403 && code === 'PASSWORD_CHANGE_REQUIRED') {
      window.dispatchEvent(new CustomEvent('erp:password-change-required'));
    }
    return Promise.reject(toApiError(error));
  },
);

// ── Typed helpers (unwrap the { data, meta } envelope) ─────────────────

export type Query = Record<string, string | number | boolean | null | undefined | string[]>;

function clean(params?: Query) {
  if (!params) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    out[k] = Array.isArray(v) ? v.join(',') : v;
  }
  return out;
}

export async function apiGet<T>(url: string, params?: Query, config?: AxiosRequestConfig): Promise<T> {
  const res = await http.get<{ data: T }>(url, { ...config, params: clean(params) });
  return res.data.data;
}

export async function apiList<T>(url: string, params?: Query): Promise<Paginated<T>> {
  const res = await http.get<{ data: T[]; meta: PageMeta }>(url, { params: clean(params) });
  return { items: res.data.data, meta: res.data.meta };
}

export async function apiPost<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const res = await http.post<{ data: T }>(url, body ?? {}, config);
  return res.data.data;
}

export async function apiPatch<T>(url: string, body: unknown): Promise<T> {
  const res = await http.patch<{ data: T }>(url, body);
  return res.data.data;
}

export async function apiPut<T>(url: string, body: unknown): Promise<T> {
  const res = await http.put<{ data: T }>(url, body);
  return res.data.data;
}

export async function apiDelete<T>(url: string): Promise<T> {
  const res = await http.delete<{ data: T }>(url);
  return res.data.data;
}

/** Downloads a file through the authenticated client (no tokens in URLs). */
export async function downloadFile(url: string, params?: Query, fallbackName = 'download'): Promise<void> {
  const res = await http.get<Blob>(url, { params: clean(params), responseType: 'blob' });
  const disposition = String(res.headers['content-disposition'] ?? '');
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? fallbackName;
  saveBlob(res.data, name);
}

/** Saves a Blob as a file. The link is attached and the URL kept alive briefly: Firefox and Safari can drop downloads otherwise. */
export function saveBlob(blob: Blob, name: string): void {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** Opens an authenticated file (e.g. an image or PDF) in a new tab. */
export async function openFile(url: string): Promise<void> {
  const res = await http.get<Blob>(url, { responseType: 'blob' });
  const href = URL.createObjectURL(res.data);
  window.open(href, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}
