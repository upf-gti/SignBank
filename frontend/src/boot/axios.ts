import { boot } from 'quasar/wrappers';
import axios, { type AxiosInstance, type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import useUser from 'src/stores/user.store'
import { useAuthentication } from 'src/hooks/useAuthentication'

declare module 'vue' {
  interface ComponentCustomProperties {
    $axios: AxiosInstance;
    $api: AxiosInstance;
  }
}

// Get BASE_URL from environment or use default for development
const BASE_URL = import.meta.env.VITE_BASE_URL || window.location.hostname;
const api = axios.create({ 
  baseURL: `${window.location.protocol}//${BASE_URL}/api`,
  withCredentials: true
});

// Add request interceptor
api.interceptors.request.use(config => {
  const userStore = useUser()
  const token = userStore.access_token
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auth endpoints answer 401 for wrong credentials or a missing session; refreshing would not help.
const AUTH_ENDPOINTS = ['/auth/login', '/auth/refresh', '/auth/logout'];

type RetriableConfig = InternalAxiosRequestConfig & { _retriedAfterRefresh?: boolean };

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetriableConfig | undefined;
    const isAuthEndpoint = AUTH_ENDPOINTS.some((path) => originalRequest?.url?.includes(path));

    if (error.response?.status !== 401 || !originalRequest || isAuthEndpoint) {
      return Promise.reject(error);
    }

    const userStore = useUser();
    const auth = useAuthentication();
    if (originalRequest._retriedAfterRefresh || !userStore.isLoggedIn) {
      auth.expireSession();
      return Promise.reject(error);
    }

    const sentToken = String(originalRequest.headers.Authorization ?? '').replace(/^Bearer /, '');
    try {
      // Another request may already have refreshed while this one was in flight.
      if (sentToken === userStore.access_token) {
        await auth.refreshToken();
      }
    } catch {
      auth.expireSession();
      return Promise.reject(error);
    }

    originalRequest._retriedAfterRefresh = true;
    originalRequest.headers.Authorization = `Bearer ${userStore.access_token}`;
    return api(originalRequest);
  }
);

export default boot(({ app }) => {
  app.config.globalProperties.$axios = axios;
  app.config.globalProperties.$api = api;
});

export { api as apiClient };