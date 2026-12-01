import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';
import { Keyboard } from '@capacitor/keyboard';

export interface SavedAccountSummary {
  id: string;
  name: string;
  lastName?: string;
  email: string;
  avatar: string;
  authProvider?: 'email' | 'google' | 'apple';
  sessionToken?: string;
  lastUsedAt: string;
}

const KNOWN_ACCOUNTS_KEY = 'kabaly_known_accounts';
const LAST_EMAIL_KEY = 'kabaly_last_email';

export function isNativeAppleApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
  } catch {
    return false;
  }
}

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function saveSecureToken(token: string | null): Promise<void> {
  if (typeof window !== 'undefined') {
    if (token) {
      localStorage.setItem('kabaly_session_token', token);
    } else {
      localStorage.removeItem('kabaly_session_token');
    }
  }
  if (isNativePlatform()) {
    try {
      if (token) {
        await Preferences.set({ key: 'kabaly_session_token', value: token });
      } else {
        await Preferences.remove({ key: 'kabaly_session_token' });
      }
    } catch {}
  }
}

export async function getSecureToken(): Promise<string | null> {
  if (isNativePlatform()) {
    try {
      const { value } = await Preferences.get({ key: 'kabaly_session_token' });
      if (value) return value;
    } catch {}
  }
  if (typeof window !== 'undefined') {
    return localStorage.getItem('kabaly_session_token');
  }
  return null;
}

export function getLastUsedEmail(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(LAST_EMAIL_KEY) || '';
}

export function setLastUsedEmail(email: string): void {
  if (typeof window === 'undefined') return;
  if (email) {
    localStorage.setItem(LAST_EMAIL_KEY, email.trim().toLowerCase());
  }
}

export function getKnownAccounts(): SavedAccountSummary[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KNOWN_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveKnownAccount(user: any, sessionToken?: string): void {
  if (typeof window === 'undefined' || !user?.id) return;
  setLastUsedEmail(user.email || '');
  const list = getKnownAccounts().filter((a) => a.id !== user.id);
  const updated: SavedAccountSummary[] = [
    {
      id: user.id,
      name: user.name,
      lastName: user.lastName,
      email: user.email,
      avatar: user.avatar,
      authProvider: user.authProvider || 'email',
      sessionToken,
      lastUsedAt: new Date().toISOString(),
    },
    ...list,
  ].slice(0, 5);
  localStorage.setItem(KNOWN_ACCOUNTS_KEY, JSON.stringify(updated));
}

export function removeKnownAccount(userId: string): void {
  if (typeof window === 'undefined') return;
  const list = getKnownAccounts().filter((a) => a.id !== userId);
  localStorage.setItem(KNOWN_ACCOUNTS_KEY, JSON.stringify(list));
}

export function isBiometricSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.PublicKeyCredential) || isNativeAppleApp();
}

export async function initNativeShell(
  themeMode: 'night' | 'day',
  onNetworkChange?: (connected: boolean) => void
): Promise<() => void> {
  let cleanupFns: (() => void)[] = [];

  if (isNativePlatform()) {
    try {
      await StatusBar.setStyle({ style: themeMode === 'day' ? Style.Light : Style.Dark });
      await SplashScreen.hide();
    } catch {}
    try {
      await Keyboard.setResizeMode({ mode: 'body' as any });
    } catch {}
  }

  try {
    const status = await Network.getStatus();
    onNetworkChange?.(status.connected);
    const listener = await Network.addListener('networkStatusChange', (s) => {
      onNetworkChange?.(s.connected);
    });
    cleanupFns.push(() => listener.remove());
  } catch {
    const handleOnline = () => onNetworkChange?.(true);
    const handleOffline = () => onNetworkChange?.(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    cleanupFns.push(() => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    });
  }

  return () => {
    cleanupFns.forEach((fn) => fn());
  };
}
