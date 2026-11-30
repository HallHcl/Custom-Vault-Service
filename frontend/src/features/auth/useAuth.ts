import { useCallback, useEffect, useSyncExternalStore } from "react";
import api from "@/lib/api";
import { getToken, setToken } from "@/lib/authToken";

export interface AuthPerson {
  id: string;
  name: string;
  email: string | null;
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  peopleId: string | null;
  person?: AuthPerson | null;
  roles: string[];
  /** Present on GET /auth/me (NULL resolved to "light" server-side); absent
   *  from the POST /auth/login payload. */
  theme_preference?: "light" | "dark";
  filter_preferences?: Record<string, any>;
}

export interface RegistrationStatus {
  isOpen: boolean;
  remainingSlots: number;
  maxAllowed: number;
  currentCount: number;
}

export async function fetchRegistrationStatus(): Promise<RegistrationStatus> {
  const { data } = await api.get<RegistrationStatus>("/auth/register-status");
  return data;
}

interface AuthState {
  user: AuthUser | null;
  status: "loading" | "authenticated" | "unauthenticated";
}

let state: AuthState = {
  user: null,
  status: getToken() ? "loading" : "unauthenticated",
};

const listeners = new Set<() => void>();

function setState(next: Partial<AuthState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return state;
}

let hydrationStarted = false;

async function hydrate() {
  if (hydrationStarted) return;
  hydrationStarted = true;

  const token = getToken();
  if (!token) {
    setState({ status: "unauthenticated", user: null });
    return;
  }

  try {
    const { data } = await api.get<AuthUser>("/auth/me");
    setState({ user: data, status: "authenticated" });
  } catch {
    setToken(null);
    setState({ user: null, status: "unauthenticated" });
  }
}

export interface UseAuthReturn {
  user: AuthUser | null;
  roles: string[];
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  register: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  updateLinkedPerson: (peopleId: string) => Promise<AuthUser>;
  updateFilterPreferences?: (pageKey: string, preferences: Record<string, any>) => Promise<AuthUser>;
}

export function useAuth(): UseAuthReturn {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);

  useEffect(() => {
    hydrate();
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const { data } = await api.post<{ token: string; user: AuthUser }>(
      "/auth/login",
      { username, password }
    );
    setToken(data.token);
    // Re-fetch through /auth/me so `user` carries fields the login payload
    // omits (theme_preference) — the theme wiring reads it as its source of
    // truth on boot.
    try {
      const me = await api.get<AuthUser>("/auth/me");
      setState({ user: me.data, status: "authenticated" });
      return me.data;
    } catch {
      setState({ user: data.user, status: "authenticated" });
      return data.user;
    }
  }, []);

  const register = useCallback(async (username: string, password: string) => {
    const { data } = await api.post<{ token: string; user: AuthUser }>(
      "/auth/register",
      { username, password }
    );
    setToken(data.token);
    try {
      const me = await api.get<AuthUser>("/auth/me");
      setState({ user: me.data, status: "authenticated" });
      return me.data;
    } catch {
      setState({ user: data.user, status: "authenticated" });
      return data.user;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // token is cleared client-side regardless of network failure
    }
    setToken(null);
    setState({ user: null, status: "unauthenticated" });
  }, []);

  const updateLinkedPerson = useCallback(async (peopleId: string) => {
    const { data } = await api.put<{ token: string; user: AuthUser }>(
      "/auth/me/person",
      { people_id: peopleId }
    );
    setToken(data.token);
    setState({ user: data.user, status: "authenticated" });
    return data.user;
  }, []);

  const updateFilterPreferences = useCallback(
    async (pageKey: string, preferences: Record<string, any>) => {
      const current = state.user?.filter_preferences ?? {};
      const nextFilterPrefs = {
        ...current,
        [pageKey]: preferences,
      };

      if (state.user) {
        setState({
          user: {
            ...state.user,
            filter_preferences: nextFilterPrefs,
          },
        });
      }

      try {
        const { data } = await api.patch<AuthUser>("/auth/me", {
          filter_preferences: {
            [pageKey]: preferences,
          },
        });
        setState({ user: data, status: "authenticated" });
        return data;
      } catch (err) {
        try {
          const me = await api.get<AuthUser>("/auth/me");
          setState({ user: me.data, status: "authenticated" });
        } catch {
          // ignore
        }
        throw err;
      }
    },
    []
  );

  return {
    user: snapshot.user,
    roles: snapshot.user?.roles ?? [],
    isAuthenticated: snapshot.status === "authenticated",
    isLoading: snapshot.status === "loading",
    login,
    register,
    logout,
    updateLinkedPerson,
    updateFilterPreferences,
  };
}
