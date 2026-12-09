import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type Auth
} from 'firebase/auth';
import type { RuntimeConfigResponse } from '../types/api';
import { API_BASE_URL } from '../services/apiClient';

export type AppMode = 'demo' | 'workspace';

export interface ClientUser {
  uid: string;
  displayName: string;
  email?: string;
  isSandbox: boolean;
}

interface AppModeContextValue {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  runtimeConfig: RuntimeConfigResponse | null;
  user: ClientUser | null;
  authLoading: boolean;
  getAuthToken: () => Promise<string | null>;
  signInSandbox: (uid: string, displayName: string) => void;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (email: string, password: string, displayName: string) => Promise<void>;
  signInGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AppModeContext = createContext<AppModeContextValue | null>(null);

const SANDBOX_STORAGE_KEY = 'returnloop_sandbox_user_v1';
const MODE_STORAGE_KEY = 'returnloop_app_mode_v1';

function safeGetStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage?.getItem === 'function') {
      return window.localStorage.getItem(key);
    }
  } catch {
    // ignore storage restriction
  }
  return null;
}

function safeSetStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage?.setItem === 'function') {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage restriction
  }
}

function safeRemoveStorage(key: string): void {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage?.removeItem === 'function') {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage restriction
  }
}

export function AppModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<AppMode>(() => {
    const saved = safeGetStorage(MODE_STORAGE_KEY);
    return saved === 'workspace' ? 'workspace' : 'demo';
  });
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfigResponse | null>(null);
  const [user, setUser] = useState<ClientUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [firebaseAuth, setFirebaseAuth] = useState<Auth | null>(null);

  const setMode = useCallback((next: AppMode) => {
    setModeState(next);
    safeSetStorage(MODE_STORAGE_KEY, next);
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    async function init() {
      const envFirebaseConfig =
        import.meta.env.VITE_FIREBASE_API_KEY &&
        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN &&
        import.meta.env.VITE_FIREBASE_PROJECT_ID
          ? {
              apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
              authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
              projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
              appId: import.meta.env.VITE_FIREBASE_APP_ID ?? ''
            }
          : null;

      try {
        const res = await fetch(`${API_BASE_URL}/api/config`);
        if (!res.ok) throw new Error('Config fetch failed');
        const cfg = (await res.json()) as RuntimeConfigResponse;
        if (!active) return;
        const resolvedFirebaseConfig = cfg.firebaseWebConfig ?? envFirebaseConfig;
        setRuntimeConfig({
          ...cfg,
          firebaseClientConfigured: Boolean(resolvedFirebaseConfig),
          firebaseWebConfig: resolvedFirebaseConfig
        });

        if (resolvedFirebaseConfig) {
          let fbApp: FirebaseApp;
          if (getApps().length === 0) {
            fbApp = initializeApp(resolvedFirebaseConfig);
          } else {
            fbApp = getApps()[0];
          }
          const auth = getAuth(fbApp);
          setFirebaseAuth(auth);
          unsubscribe = onAuthStateChanged(auth, (fbUser) => {
            if (!active) return;
            if (fbUser) {
              setUser({
                uid: fbUser.uid,
                displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Member',
                email: fbUser.email ?? undefined,
                isSandbox: false
              });
            } else {
              setUser(null);
            }
            setAuthLoading(false);
          });
          return;
        }
      } catch {
        // Fallback smoothly to local sandbox if /api/config unreachable during early test/mount
      }

      if (!active) return;
      const savedSandbox = safeGetStorage(SANDBOX_STORAGE_KEY);
      if (savedSandbox) {
        try {
          const parsed = JSON.parse(savedSandbox) as { uid: string; displayName: string };
          if (parsed.uid && parsed.displayName) {
            setUser({
              uid: parsed.uid,
              displayName: parsed.displayName,
              email: `${parsed.uid}@sandbox.returnloop.local`,
              isSandbox: true
            });
          }
        } catch {
          safeRemoveStorage(SANDBOX_STORAGE_KEY);
        }
      }
      setAuthLoading(false);
    }

    init();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    if (firebaseAuth?.currentUser) {
      return firebaseAuth.currentUser.getIdToken();
    }
    if (user?.isSandbox) {
      return `local:${user.uid}:${user.displayName}`;
    }
    return null;
  }, [firebaseAuth, user]);

  const signInSandbox = useCallback((uid: string, displayName: string) => {
    const cleanUid = uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'local_user';
    const nextUser: ClientUser = {
      uid: cleanUid,
      displayName: displayName.trim() || 'Campus Member',
      email: `${cleanUid}@sandbox.returnloop.local`,
      isSandbox: true
    };
    safeSetStorage(
      SANDBOX_STORAGE_KEY,
      JSON.stringify({ uid: nextUser.uid, displayName: nextUser.displayName })
    );
    setUser(nextUser);
    setMode('workspace');
  }, [setMode]);

  const signInEmail = useCallback(
    async (email: string, password: string) => {
      if (!firebaseAuth) throw new Error('Firebase Auth is not configured in this environment.');
      await signInWithEmailAndPassword(firebaseAuth, email, password);
      setMode('workspace');
    },
    [firebaseAuth, setMode]
  );

  const signUpEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      if (!firebaseAuth) throw new Error('Firebase Auth is not configured in this environment.');
      const cred = await createUserWithEmailAndPassword(firebaseAuth, email, password);
      if (displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim() });
      }
      setMode('workspace');
    },
    [firebaseAuth, setMode]
  );

  const signInGoogle = useCallback(async () => {
    if (!firebaseAuth) throw new Error('Firebase Auth is not configured in this environment.');
    const provider = new GoogleAuthProvider();
    await signInWithPopup(firebaseAuth, provider);
    setMode('workspace');
  }, [firebaseAuth, setMode]);

  const signOut = useCallback(async () => {
    if (firebaseAuth?.currentUser) {
      await firebaseSignOut(firebaseAuth);
    }
    safeRemoveStorage(SANDBOX_STORAGE_KEY);
    setUser(null);
  }, [firebaseAuth]);

  const value = useMemo<AppModeContextValue>(
    () => ({
      mode,
      setMode,
      runtimeConfig,
      user,
      authLoading,
      getAuthToken,
      signInSandbox,
      signInEmail,
      signUpEmail,
      signInGoogle,
      signOut
    }),
    [
      mode,
      setMode,
      runtimeConfig,
      user,
      authLoading,
      getAuthToken,
      signInSandbox,
      signInEmail,
      signUpEmail,
      signInGoogle,
      signOut
    ]
  );

  return <AppModeContext.Provider value={value}>{children}</AppModeContext.Provider>;
}

export function useAppMode() {
  const ctx = useContext(AppModeContext);
  if (!ctx) throw new Error('useAppMode must be used inside AppModeProvider');
  return ctx;
}

