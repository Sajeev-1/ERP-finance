import axios, { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useAuthStore } from '@/stores/auth.store';
import type { Profile } from '@/types/api';
import { refreshSession } from './http';

const user = { id: 'u1', email: 'a@b.lk', fullName: 'A', mustChangePassword: false } as unknown as Profile;
const original = axios.defaults.adapter;

function respondWith(status: number, data: unknown = {}): AxiosAdapter {
  return async (config: InternalAxiosRequestConfig) => {
    const response = { status, statusText: String(status), data, headers: {}, config };
    if (status >= 400) throw new AxiosError(`HTTP ${status}`, String(status), config, null, response);
    return response;
  };
}

describe('refreshSession', () => {
  beforeEach(() => useAuthStore.getState().setSession('old-token', user));
  afterEach(() => {
    axios.defaults.adapter = original;
  });

  it('stores the new session on success', async () => {
    axios.defaults.adapter = respondWith(200, { data: { accessToken: 'new-token', user } });
    await expect(refreshSession()).resolves.toMatchObject({ accessToken: 'new-token' });
    expect(useAuthStore.getState().accessToken).toBe('new-token');
  });

  it('signs out when the server rejects the refresh token', async () => {
    axios.defaults.adapter = respondWith(401, { code: 'SESSION_REVOKED' });
    await expect(refreshSession()).resolves.toBeNull();
    expect(useAuthStore.getState().status).toBe('anonymous');
  });

  it.each([429, 500, 503])('keeps the session when the refresh fails with %i', async (status) => {
    axios.defaults.adapter = respondWith(status, { message: 'busy' });
    await expect(refreshSession()).rejects.toMatchObject({ status });
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', accessToken: 'old-token' });
  });

  it('keeps the session when the network is down', async () => {
    axios.defaults.adapter = async (config) => {
      throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    };
    await expect(refreshSession()).rejects.toMatchObject({ code: 'NETWORK' });
    expect(useAuthStore.getState().status).toBe('authenticated');
  });
});
