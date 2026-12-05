import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import type { Actor, CafeSettings } from '../types.ts';

export type SyncResource =
  | 'tables'
  | 'orders'
  | 'bills'
  | 'purchases'
  | 'expenses'
  | 'incomes'
  | 'menu'
  | 'employees'
  | 'settings'
  | 'offers'
  | 'loyalty';

interface AuthContextValue {
  actor: Actor | null;
  settings: CafeSettings | null;
  loading: boolean;
  wsConnected: boolean;
  syncVersion: Record<SyncResource, number>;
  remotePrintBillId: number | null;
  clearRemotePrintBill: () => void;
  loginWithGoogle: () => Promise<void>;
  loginWithStaffCredentials: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  apiFetch: <T = any>(path: string, init?: RequestInit) => Promise<T>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const initialSyncVersion: Record<SyncResource, number> = {
  tables: 0,
  orders: 0,
  bills: 0,
  purchases: 0,
  expenses: 0,
  incomes: 0,
  menu: 0,
  employees: 0,
  settings: 0,
  offers: 0,
  loyalty: 0,
};

const DEFAULT_CAFE_SETTINGS: CafeSettings = {
  id: 1,
  cafeName: 'KIAAN CAFE',
  tagline: 'A Cozy Kingdom of Flavors',
  address: 'Ground Floor, Via Aroma Piazza, City Center',
  phone: '+91 98765 43210',
  email: 'hello@kiaancafe.in',
  gstin: '',
  logoUrl: '/src/assets/images/kiaan_logo.png',
  defaultTaxRate: '5.00',
  taxEnabled: true,
  taxLabel: 'GST',
  printerPaperWidth: '80mm',
  autoPrintOnLaptop: false,
  billFooterNote: 'Kiaan · Warm Bites. Cozy Vibes.',
  showLogoOnBill: true,
  showGstOnBill: true,
  billPrefix: 'KC',
  loyaltyEnabled: true,
  loyaltyPointsPerBill: 5,
  loyaltyMinBillAmount: '150.00',
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  // Staff token is held strictly in React state / memory (never localStorage)
  const [staffToken, setStaffToken] = useState<string | null>(null);
  const [actor, setActor] = useState<Actor | null>(null);
  const [settings, setSettings] = useState<CafeSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [syncVersion, setSyncVersion] = useState<Record<SyncResource, number>>(initialSyncVersion);
  const [remotePrintBillId, setRemotePrintBillId] = useState<number | null>(null);

  const staffTokenRef = useRef<string | null>(null);
  staffTokenRef.current = staffToken;
  const firebaseUserRef = useRef<User | null>(null);
  firebaseUserRef.current = firebaseUser;

  const getActiveToken = useCallback(async (): Promise<string | null> => {
    if (staffTokenRef.current) return staffTokenRef.current;
    if (firebaseUserRef.current) {
      return await firebaseUserRef.current.getIdToken();
    }
    return null;
  }, []);

  const apiFetch = useCallback(
    async <T = any>(path: string, init?: RequestInit): Promise<T> => {
      const token = await getActiveToken();
      const headers = new Headers(init?.headers || {});
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(path, { ...init, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [getActiveToken]
  );

  const refreshProfile = useCallback(async () => {
    const token = await getActiveToken();
    if (!token) {
      setActor(null);
      return;
    }
    const data = await apiFetch<{ actor: Actor; settings: CafeSettings }>('/api/auth/me');
    setActor(data.actor);
    setSettings(data.settings || DEFAULT_CAFE_SETTINGS);
  }, [apiFetch, getActiveToken]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      firebaseUserRef.current = user;
      if (user) {
        setStaffToken(null);
        staffTokenRef.current = null;
        try {
          const token = await user.getIdToken();
          const res = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const data = await res.json();
            setActor(data.actor);
            setSettings(data.settings || DEFAULT_CAFE_SETTINGS);
          } else {
            setActor(null);
          }
        } catch (err) {
          console.error('Failed to sync Firebase auth session:', err);
          setActor(null);
        }
      } else if (!staffTokenRef.current) {
        setActor(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  // Re-fetch settings whenever settings sync event arrives or actor logs in without settings
  useEffect(() => {
    if (!actor) return;
    if (syncVersion.settings === 0 && settings) return;
    apiFetch<CafeSettings>('/api/settings')
      .then((s) => setSettings(s || DEFAULT_CAFE_SETTINGS))
      .catch(() => {
        setSettings((prev) => prev || DEFAULT_CAFE_SETTINGS);
      });
  }, [actor, syncVersion.settings, settings, apiFetch]);

  // WebSocket real-time synchronization between mobile phone and laptop
  useEffect(() => {
    if (!actor) {
      setWsConnected(false);
      return;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let attempt = 0;

    const connect = async () => {
      if (disposed) return;
      try {
        const token = await getActiveToken();
        if (!token || disposed) return;
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          attempt = 0;
          setWsConnected(true);
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'sync' && Array.isArray(msg.resources)) {
              setSyncVersion((prev) => {
                const next = { ...prev };
                for (const r of msg.resources as SyncResource[]) {
                  if (r in next) next[r] = next[r] + 1;
                }
                return next;
              });
            } else if (msg.type === 'print:bill' && typeof msg.billId === 'number') {
              setRemotePrintBillId(msg.billId);
            }
          } catch {
            // Ignore malformed socket frames
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (!disposed) {
            const delay = Math.min(10000, 1000 * Math.pow(1.5, attempt));
            attempt += 1;
            reconnectTimer = setTimeout(connect, delay);
          }
        };

        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 3000);
        }
      }
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [actor, getActiveToken]);

  const loginWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    const token = await cred.user.getIdToken();
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to verify Google sign-in with server');
    }
    setFirebaseUser(cred.user);
    firebaseUserRef.current = cred.user;
    setStaffToken(null);
    staffTokenRef.current = null;
    setActor(data.actor);
    setSettings(data.settings || DEFAULT_CAFE_SETTINGS);
  }, []);

  const loginWithStaffCredentials = useCallback(async (username: string, password: string) => {
    const res = await fetch('/api/auth/staff-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Sign-in failed (${res.status}). Please try again.`);
    }
    setStaffToken(data.token);
    staffTokenRef.current = data.token;
    setActor(data.actor);
    try {
      const settingsRes = await fetch('/api/settings', {
        headers: { Authorization: `Bearer ${data.token}` },
      });
      if (settingsRes.ok) {
        const s = await settingsRes.json().catch(() => null);
        setSettings(s || DEFAULT_CAFE_SETTINGS);
      } else {
        setSettings(DEFAULT_CAFE_SETTINGS);
      }
    } catch {
      setSettings(DEFAULT_CAFE_SETTINGS);
    }
  }, []);

  const logout = useCallback(async () => {
    const currentStaffToken = staffTokenRef.current;
    setStaffToken(null);
    staffTokenRef.current = null;
    if (currentStaffToken) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${currentStaffToken}` },
      }).catch(() => {});
    }
    if (firebaseUserRef.current) {
      await signOut(auth);
    }
    setActor(null);
  }, []);

  const clearRemotePrintBill = useCallback(() => setRemotePrintBillId(null), []);

  return (
    <AuthContext.Provider
      value={{
        actor,
        settings,
        loading,
        wsConnected,
        syncVersion,
        remotePrintBillId,
        clearRemotePrintBill,
        loginWithGoogle,
        loginWithStaffCredentials,
        logout,
        apiFetch,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
