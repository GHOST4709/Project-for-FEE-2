import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../services/api';
import { MOCK_AUTH_ENABLED } from '../services/runtimeMode';

const AuthContext = createContext(null);

const KEYS = {
  loggedIn: 'bridge_logged_in',
  name: 'bridge_user_name',
  email: 'bridge_user_email',
  college: 'bridge_user_college',
  users: 'bridge_users',
};

const EMPTY_SESSION = {
  isLoggedIn: false,
  id: null,
  name: '',
  email: '',
  college: '',
  role: 'student',
  emailVerified: false,
};

function readLocalSession() {
  const email = localStorage.getItem(KEYS.email) || '';
  const profile = getUsers().find((user) => user.email === email);
  const isLoggedIn = localStorage.getItem(KEYS.loggedIn) === 'true';
  return {
    ...EMPTY_SESSION,
    isLoggedIn,
    id: email || null,
    name: localStorage.getItem(KEYS.name) || '',
    email,
    college: localStorage.getItem(KEYS.college) || '',
    role: profile?.role || 'student',
    emailVerified: isLoggedIn,
  };
}

function getUsers() {
  try {
    return JSON.parse(localStorage.getItem(KEYS.users) || '[]');
  } catch {
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(KEYS.users, JSON.stringify(users));
}

function writeLocalSession(user) {
  localStorage.setItem(KEYS.loggedIn, 'true');
  localStorage.setItem(KEYS.name, user.name);
  localStorage.setItem(KEYS.email, user.email);
  localStorage.setItem(KEYS.college, user.college || 'Main Campus');
}

function clearLocalSession() {
  [KEYS.loggedIn, KEYS.name, KEYS.email, KEYS.college].forEach((key) => localStorage.removeItem(key));
}

function toSession(user) {
  if (!user) return EMPTY_SESSION;
  return {
    isLoggedIn: true,
    id: user.id ?? null,
    name: user.name || '',
    email: user.email || '',
    college: user.college || '',
    role: user.role || 'student',
    // The local mock has no mailbox, so treat its demo accounts as verified.
    // Live sessions always use the server-provided verification timestamp.
    emailVerified: Boolean(user.emailVerified ?? MOCK_AUTH_ENABLED),
  };
}

function getResponseCode(error, fallback) {
  return error.response?.data?.code || fallback;
}

export function getInitials(fullName) {
  const parts = (fullName || 'Student').trim().split(/\s+/);
  let initials = parts[0].charAt(0);
  if (parts.length > 1) initials += parts[parts.length - 1].charAt(0);
  return initials.toUpperCase();
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => (MOCK_AUTH_ENABLED ? readLocalSession() : EMPTY_SESSION));
  const [loading, setLoading] = useState(!MOCK_AUTH_ENABLED);

  const refreshSession = useCallback(async () => {
    if (MOCK_AUTH_ENABLED) {
      setSession(readLocalSession());
      return;
    }
    setLoading(true);
    try {
      const { user } = await authApi.me();
      setSession(toSession(user));
    } catch {
      setSession(EMPTY_SESSION);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (MOCK_AUTH_ENABLED) {
      const onStorage = (event) => {
        if (event.key && Object.values(KEYS).includes(event.key)) setSession(readLocalSession());
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    }

    let cancelled = false;
    authApi
      .me()
      .then(({ user }) => {
        if (!cancelled) setSession(toSession(user));
      })
      .catch(() => {
        if (!cancelled) setSession(EMPTY_SESSION);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const startSession = useCallback((user) => {
    if (MOCK_AUTH_ENABLED) writeLocalSession(user);
    setSession(toSession(user));
  }, []);

  const login = useCallback(
    async ({ email, password }) => {
      const normalised = email.trim().toLowerCase();

      if (MOCK_AUTH_ENABLED) {
        const match = getUsers().find((user) => user.email.toLowerCase() === normalised);
        if (!match) return { ok: false, reason: 'not_found' };
        if (match.password !== password) return { ok: false, reason: 'wrong_password' };
        startSession(match);
        return { ok: true, user: match };
      }

      try {
        const { user } = await authApi.login({ email: normalised, password });
        startSession(user);
        return { ok: true, user };
      } catch (error) {
        return { ok: false, reason: getResponseCode(error, 'invalid_credentials') };
      }
    },
    [startSession],
  );

  const signup = useCallback(
    async ({ name, email, college, password }) => {
      const normalised = email.trim().toLowerCase();

      if (MOCK_AUTH_ENABLED) {
        const users = getUsers();
        if (users.some((user) => user.email.toLowerCase() === normalised)) return { ok: false, reason: 'exists' };

        const user = { name: name.trim(), email: normalised, college: college.trim(), password };
        saveUsers([...users, user]);
        startSession(user);
        return { ok: true, user };
      }

      try {
        const { user, verificationSent } = await authApi.register({ name: name.trim(), email: normalised, college: college.trim(), password });
        startSession(user);
        return { ok: true, user, verificationSent };
      } catch (error) {
        return { ok: false, reason: getResponseCode(error, 'server_error') };
      }
    },
    [startSession],
  );

  const loginAsGuest = useCallback(() => {
    if (!MOCK_AUTH_ENABLED) return { ok: false, reason: 'disabled' };
    const user = { name: 'Alex Rivera', email: 'guest@bridge.app', college: 'Main Campus' };
    startSession(user);
    return { ok: true, user };
  }, [startSession]);

  const logout = useCallback(async () => {
    try {
      if (MOCK_AUTH_ENABLED) clearLocalSession();
      else await authApi.logout();
    } catch {
      // Clear the local UI session even if the API is temporarily unavailable.
    } finally {
      setSession(EMPTY_SESSION);
    }
  }, []);

  const requestEmailVerification = useCallback(async () => {
    if (MOCK_AUTH_ENABLED) return { ok: false, reason: 'development_mock' };
    try {
      return { ok: true, ...(await authApi.resendVerification()) };
    } catch (error) {
      return { ok: false, reason: error.response?.data?.code || 'server_error' };
    }
  }, []);

  const value = useMemo(() => {
    const displayName = session.name || 'Student';
    return {
      isLoggedIn: session.isLoggedIn,
      loading,
      allowGuest: MOCK_AUTH_ENABLED,
      user: {
        id: session.id,
        name: displayName,
        firstName: displayName.trim().split(' ')[0],
        initials: getInitials(displayName),
        email: session.email,
        college: session.college,
        role: session.role,
        emailVerified: session.emailVerified,
      },
      login,
      signup,
      loginAsGuest,
      logout,
      refreshSession,
      requestEmailVerification,
    };
  }, [session, loading, login, signup, loginAsGuest, logout, refreshSession, requestEmailVerification]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
