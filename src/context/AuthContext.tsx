import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth';
import { ApiError, apiRequest, setAuthToken } from '../lib/apiClient';
import { auth, googleAuthProvider, syncFirebaseUserProfile } from '../lib/firebase';
import type { Permission, UserAccount, UserRole } from '../types/incidentpilot';

interface AuthResponse {
  token: string;
  user: UserAccount;
  permissions: Permission[];
}

interface AuthContextValue {
  user: UserAccount | null;
  permissions: Permission[];
  loading: boolean;
  error: string | null;
  mismatchPortalRole: UserRole | null;
  can: (permission: Permission) => boolean;
  loginWithGoogle: (portalRole?: UserRole) => Promise<void>;
  loginWithCredentials: (email: string, password: string, portalRole?: UserRole) => Promise<void>;
  registerWithCredentials: (
    name: string,
    email: string,
    password: string,
    portalRole?: UserRole
  ) => Promise<void>;
  loginWithSampleRole: (userId: string, portalRole?: UserRole) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearError: () => void;
}

const VALID_PORTAL_ROLES = new Set<UserRole>(['administrator', 'engineering_manager', 'engineer']);

function formatAuthError(err: unknown, fallback: string): {
  message: string;
  mismatchRole: UserRole | null;
} {
  if (err instanceof ApiError) {
    const mismatchRole =
      err.code === 'PORTAL_ROLE_MISMATCH' &&
      err.assignedRole &&
      VALID_PORTAL_ROLES.has(err.assignedRole as UserRole)
        ? (err.assignedRole as UserRole)
        : null;
    return { message: err.message, mismatchRole };
  }

  const fbCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  if (fbCode === 'auth/popup-blocked') {
    return {
      message:
        'Google Sign-In popup was blocked by your browser or embedded iframe. Allow popups for this site, open the app in a new tab, or sign in with Email/Password or the Demo Account button.',
      mismatchRole: null,
    };
  }
  if (fbCode === 'auth/popup-closed-by-user' || fbCode === 'auth/cancelled-popup-request') {
    return {
      message: 'Google Sign-In popup was closed before completing authentication. Try again or use Email/Password or Demo Sign-In.',
      mismatchRole: null,
    };
  }
  if (fbCode === 'auth/unauthorized-domain') {
    return {
      message:
        'This preview domain is not yet allowlisted for Firebase Google Sign-In popups. Use Email/Password or the Demo Account Sign-In button, or open the authorized host.',
      mismatchRole: null,
    };
  }
  if (fbCode === 'auth/operation-not-allowed') {
    return {
      message: 'Google Sign-In provider is not enabled for this Firebase project yet. Use Email/Password or Demo Sign-In.',
      mismatchRole: null,
    };
  }

  return {
    message: err instanceof Error ? err.message : fallback,
    mismatchRole: null,
  };
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatchPortalRole, setMismatchPortalRole] = useState<UserRole | null>(null);

  // Ensure every fresh browser visit starts cleanly at the public Landing Page
  useEffect(() => {
    setAuthToken(null);
    if (auth.currentUser) {
      void firebaseSignOut(auth).catch(() => undefined);
    }
  }, []);

  const applySession = useCallback((data: AuthResponse) => {
    setAuthToken(data.token);
    setUser(data.user);
    setPermissions(data.permissions);
    setError(null);
    setMismatchPortalRole(null);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    setMismatchPortalRole(null);
  }, []);

  const loginWithGoogle = useCallback(async (portalRole?: UserRole) => {
    clearError();
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      setAuthToken(idToken);
      const verified = await apiRequest<{ user: UserAccount; permissions: Permission[] }>(
        '/api/auth/portal-verify',
        {
          method: 'POST',
          body: JSON.stringify({ portalRole }),
        }
      );
      setUser(verified.user);
      setPermissions(verified.permissions);
      setError(null);
      setMismatchPortalRole(null);
      await syncFirebaseUserProfile(verified.user).catch(() => undefined);
    } catch (err) {
      setAuthToken(null);
      if (auth.currentUser) {
        await firebaseSignOut(auth).catch(() => undefined);
      }
      const parsed = formatAuthError(err, 'Google Sign-In failed or is unavailable.');
      setError(parsed.message);
      setMismatchPortalRole(parsed.mismatchRole);
      throw err;
    }
  }, [clearError]);

  const loginWithCredentials = useCallback(
    async (email: string, password: string, portalRole?: UserRole) => {
      clearError();
      try {
        const data = await apiRequest<AuthResponse>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, portalRole }),
        });
        applySession(data);
      } catch (err) {
        const parsed = formatAuthError(err, 'Authentication failed.');
        setError(parsed.message);
        setMismatchPortalRole(parsed.mismatchRole);
        throw err;
      }
    },
    [applySession, clearError]
  );

  const registerWithCredentials = useCallback(
    async (name: string, email: string, password: string, portalRole?: UserRole) => {
      clearError();
      try {
        const data = await apiRequest<AuthResponse>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, portalRole }),
        });
        applySession(data);
      } catch (err) {
        const parsed = formatAuthError(err, 'Registration failed.');
        setError(parsed.message);
        setMismatchPortalRole(parsed.mismatchRole);
        throw err;
      }
    },
    [applySession, clearError]
  );

  const loginWithSampleRole = useCallback(
    async (userId: string, portalRole?: UserRole) => {
      clearError();
      try {
        const data = await apiRequest<AuthResponse>('/api/auth/sample-role-session', {
          method: 'POST',
          body: JSON.stringify({ userId, portalRole }),
        });
        applySession(data);
      } catch (err) {
        const parsed = formatAuthError(err, 'Demo login failed.');
        setError(parsed.message);
        setMismatchPortalRole(parsed.mismatchRole);
        throw err;
      }
    },
    [applySession, clearError]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network failure on logout cleanup
    }
    if (auth.currentUser) {
      await firebaseSignOut(auth).catch(() => undefined);
    }
    setAuthToken(null);
    setUser(null);
    setPermissions([]);
    clearError();
  }, [clearError]);

  const refreshProfile = useCallback(async () => {
    const me = await apiRequest<{ user: UserAccount; permissions: Permission[] }>('/api/auth/me');
    setUser(me.user);
    setPermissions(me.permissions);
  }, []);

  const can = useCallback(
    (permission: Permission) => permissions.includes(permission),
    [permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        permissions,
        loading,
        error,
        mismatchPortalRole,
        can,
        loginWithGoogle,
        loginWithCredentials,
        registerWithCredentials,
        loginWithSampleRole,
        logout,
        refreshProfile,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
