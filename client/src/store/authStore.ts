import type { UserDTO } from '@statesync/shared';
import { create } from 'zustand';
import { mainDB } from '../db/indexedDb';
import { api } from '../services/api';
import { detectBrowser, getOrCreateLocalDeviceId, getOrCreateLocalDeviceName } from '../utils/device';

interface AuthState {
  user: UserDTO | null;
  token: string | null;
  deviceId: string;
  deviceName: string;
  theme: 'dark' | 'light';
  isInitializing: boolean;
  isLoading: boolean;
  error: string | null;
  initAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  toggleTheme: () => void;
  setDeviceName: (name: string) => void;
}

const TOKEN_KEY = 'statesync_token';
const THEME_KEY = 'statesync_theme';

function applyTheme(theme: 'dark' | 'light') {
  if (typeof document === 'undefined') return;
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
  localStorage.setItem(THEME_KEY, theme);
}

const initialTheme =
  (typeof localStorage !== 'undefined' &&
    (localStorage.getItem(THEME_KEY) as 'dark' | 'light' | null)) ||
  'dark';
applyTheme(initialTheme);

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null,
  deviceId: getOrCreateLocalDeviceId(),
  deviceName: getOrCreateLocalDeviceName(),
  theme: initialTheme,
  isInitializing: true,
  isLoading: false,
  error: null,

  initAuth: async () => {
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
    if (!token) {
      set({ user: null, token: null, isInitializing: false });
      return;
    }

    try {
      const { user } = await api.auth.me(token);
      set({ user, token, isInitializing: false, error: null });

      // Register / heartbeat current device with server
      const { deviceId, deviceName } = get();
      await api.devices
        .register({
          deviceId,
          deviceName,
          browser: detectBrowser(),
        })
        .catch(() => {
          // If offline during init, device registration will succeed on reconnect
        });
    } catch {
      // If offline, check if we have a network error vs 401 unauthorized
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        // Keep token offline; session will revalidate on reconnect
        set({ isInitializing: false });
        return;
      }
      localStorage.removeItem(TOKEN_KEY);
      set({ user: null, token: null, isInitializing: false });
    }
  },

  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const { token, user } = await api.auth.login({ email, password });
      localStorage.setItem(TOKEN_KEY, token);
      set({ token, user, isLoading: false, error: null });

      const { deviceId, deviceName } = get();
      await api.devices
        .register({
          deviceId,
          deviceName,
          browser: detectBrowser(),
        })
        .catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      set({ isLoading: false, error: msg });
      throw err;
    }
  },

  register: async (name, email, password) => {
    set({ isLoading: true, error: null });
    try {
      const { token, user } = await api.auth.register({ name, email, password });
      localStorage.setItem(TOKEN_KEY, token);
      set({ token, user, isLoading: false, error: null });

      const { deviceId, deviceName } = get();
      await api.devices
        .register({
          deviceId,
          deviceName,
          browser: detectBrowser(),
        })
        .catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration failed';
      set({ isLoading: false, error: msg });
      throw err;
    }
  },

  logout: async () => {
    localStorage.removeItem(TOKEN_KEY);
    await mainDB.clearAll().catch(() => {});
    set({ user: null, token: null, error: null });
  },

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    set({ theme: next });
  },

  setDeviceName: (name) => {
    localStorage.setItem('statesync_device_name', name);
    set({ deviceName: name });
  },
}));
