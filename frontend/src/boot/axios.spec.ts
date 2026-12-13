import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';

const session = vi.hoisted(() => ({
  access_token: 'expired',
  role: 'USER',
  logouts: 0,
  get isLoggedIn() {
    return this.access_token !== '';
  },
  get isAdmin() {
    return false;
  },
  setSession(data: { access_token: string; user: { role: string } }) {
    this.access_token = data.access_token;
    this.role = data.user.role;
  },
  logout() {
    this.access_token = '';
    this.logouts += 1;
  },
}));
const notices = vi.hoisted(() => [] as string[]);

vi.stubGlobal('window', { location: { protocol: 'http:', hostname: 'localhost' } });
vi.mock('quasar/wrappers', () => ({ boot: (fn: unknown) => fn }));
vi.mock('quasar', () => ({ Notify: { create: (o: { message: string }) => notices.push(o.message) } }));
vi.mock('src/stores/user.store', () => ({ default: () => session }));
vi.mock('src/utils/translate', () => ({ default: (key: string) => key }));

const { apiClient } = await import('./axios');

// Fake API: the refresh endpoint hands out "fresh", every other route accepts only "fresh".
function fakeServer(refreshSucceeds: boolean) {
  let refreshCalls = 0;
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const respond = (status: number, data: unknown) => {
      const response = { data, status, statusText: '', headers: {}, config };
      if (status >= 400) {
        const error = Object.assign(new Error(`HTTP ${status}`), { config, response, isAxiosError: true });
        throw error;
      }
      return response;
    };
    if (config.url?.includes('/auth/refresh')) {
      refreshCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return refreshSucceeds ? respond(201, { access_token: 'fresh', user: { role: 'USER' } }) : respond(401, {});
    }
    if (config.url?.includes('/auth/login')) return respond(401, {});
    if (config.url?.includes('/auth/logout')) return respond(201, {});
    return config.headers.Authorization === 'Bearer fresh' ? respond(200, { ok: true }) : respond(401, {});
  };
  apiClient.defaults.adapter = adapter;
  return { refreshCalls: () => refreshCalls };
}

describe('axios 401 handling', () => {
  beforeEach(() => {
    session.access_token = 'expired';
    session.logouts = 0;
    notices.length = 0;
  });

  it('refreshes once for parallel requests and retries all of them', async () => {
    const server = fakeServer(true);

    const results = await Promise.all([1, 2, 3, 4, 5].map((id) => apiClient.get(`/things/${id}`)));

    expect(results.every((result) => result.status === 200)).toBe(true);
    expect(server.refreshCalls()).toBe(1);
  });

  it('expires the session once when the refresh token is no longer valid', async () => {
    const server = fakeServer(false);

    const results = await Promise.allSettled([1, 2, 3].map((id) => apiClient.get(`/things/${id}`)));

    expect(results.every((result) => result.status === 'rejected')).toBe(true);
    expect(server.refreshCalls()).toBe(1);
    expect(session.logouts).toBe(1);
    expect(notices).toEqual(['sessionExpired']);
  });

  it('passes a failed login through without touching the session', async () => {
    const server = fakeServer(true);

    await expect(apiClient.post('/auth/login', {})).rejects.toMatchObject({ response: { status: 401 } });

    expect(server.refreshCalls()).toBe(0);
    expect(session.logouts).toBe(0);
  });
});
