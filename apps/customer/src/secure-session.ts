import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * The refresh token is kept in the iOS Keychain / Android Keystore via expo-secure-store
 * (docs/09-security-testing.md). On the web there is no secure store: the token is kept in
 * sessionStorage for this browser tab only (ADR-0042), so a reload keeps the person signed in
 * but closing the tab signs them out. Refresh tokens rotate on every use and a reused one revokes
 * the whole session family, which limits what a copied token is worth. The access token itself
 * is never stored.
 */
const KEY = 'jays.refreshToken';
let memory: string | null = null;

function webStore(): Storage | null {
  try {
    return (globalThis as { sessionStorage?: Storage }).sessionStorage ?? null;
  } catch {
    return null; // Storage blocked (private mode, site data off): memory only.
  }
}

export async function saveRefreshToken(token: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    memory = token;
    const store = webStore();
    try {
      if (token) store?.setItem(KEY, token);
      else store?.removeItem(KEY);
    } catch {
      // Quota or blocked storage: the in-memory copy still works until a reload.
    }
    return;
  }
  if (token)
    await SecureStore.setItemAsync(KEY, token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  else await SecureStore.deleteItemAsync(KEY);
}

export async function loadRefreshToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (memory) return memory;
    try {
      return webStore()?.getItem(KEY) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(KEY);
}
