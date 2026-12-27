"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  api,
  getStoredToken,
  registerUnauthorizedHandler,
  removeStoredToken,
  setStoredToken,
} from "@/lib/api";
import type { LoginResponse, MeResponse, User, UserRole } from "@/types";

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (username: string, password: string) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function getDefaultRouteForRole(role: UserRole): string {
  if (role === "requestor") {
    return "/lending/form";
  }
  return "/lending/list";
}

export function getRoleDisplayLabel(role: UserRole): string {
  switch (role) {
    case "requestor":
      return "Requestor";
    case "superior":
      return "Superior";
    case "custody":
      return "Custody";
    default:
      return role;
  }
}

export function getRoleSubLabel(role: UserRole): string {
  switch (role) {
    case "requestor":
      return "Karyawan / Requestor";
    case "superior":
      return "Atasan / Superior";
    case "custody":
      return "Tim Custody";
    default:
      return role;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const storedToken = getStoredToken();
    if (!storedToken) {
      setToken(null);
      setUser(null);
      return null;
    }

    try {
      const response = await api.get<MeResponse>("/auth/me", {
        authToken: storedToken,
        skipAuthRedirect: true,
      });
      setToken(storedToken);
      setUser(response.user);
      return response.user;
    } catch {
      removeStoredToken();
      setToken(null);
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function hydrate() {
      await refreshUser();
      if (active) {
        setIsLoading(false);
      }
    }

    void hydrate();

    return () => {
      active = false;
    };
  }, [refreshUser]);

  const login = useCallback(
    async (username: string, password: string): Promise<User> => {
      const response = await api.post<LoginResponse>(
        "/auth/login",
        { username: username.trim(), password },
        { skipAuthRedirect: true, authToken: null }
      );

      setStoredToken(response.token);
      setToken(response.token);
      setUser(response.user);

      return response.user;
    },
    []
  );

  const logout = useCallback(() => {
    removeStoredToken();
    setToken(null);
    setUser(null);
    router.replace("/login");
  }, [router]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setToken(null);
      setUser(null);
      const currentPath =
        typeof window !== "undefined" ? window.location.pathname : "";
      const target =
        currentPath && currentPath !== "/" && !currentPath.startsWith("/login")
          ? `/login?redirect=${encodeURIComponent(currentPath)}`
          : "/login";
      router.replace(target);
    });
  }, [router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isLoading,
      isAuthenticated: Boolean(user && token),
      login,
      logout,
      refreshUser,
    }),
    [user, token, isLoading, login, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
