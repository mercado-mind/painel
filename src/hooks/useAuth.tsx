import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import type { User, Session } from "@supabase/supabase-js";
import { useMe } from "./useMe";

type UserRole = "admin" | "funcionario" | "cliente" | "cliente_saas" | "aluno_white_label" | "cliente_white_label" | "meta_operacional" | null;
type SubscriptionTier = "free" | "pro" | "full" | null;

interface AuthContextType {
  user: User | null;
  session: Session | null;
  role: UserRole;
  roleData: any;
  tier: SubscriptionTier;
  loading: boolean;
  signOut: () => void;
  login: (data: { session: any; user: any; roleData: any }) => void;
  refreshAuth: () => Promise<void>;
  hasAccess: (allowedRoles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function readStoredSession(): Session | null {
  try {
    const value = localStorage.getItem("mm_session");
    return value && value !== "undefined" ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

function readStoredProfile() {
  try {
    const value = localStorage.getItem("mm_profile");
    return value && value !== "undefined" ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => readStoredSession());
  const [user, setUser] = useState<User | null>(() => readStoredSession()?.user || null);
  const [roleData, setRoleData] = useState<any>(() => readStoredProfile());
  const [role, setRole] = useState<UserRole>(() => readStoredProfile()?.role || null);
  const [tier, setTier] = useState<SubscriptionTier>(() => readStoredProfile()?.tier || "free");
  const [loading, setLoading] = useState(() => Boolean(readStoredSession()));
  const navigate = useNavigate();

  const { data: authData, isLoading: authQueryLoading, error: authQueryError, refetch } = useMe(Boolean(session));

  const login = useCallback((data: { session: any; user: any; roleData: any }) => {
    if (data.session) {
      localStorage.setItem("mm_session", JSON.stringify(data.session));
      setSession(data.session);
    }

    if (data.roleData) {
      localStorage.setItem("mm_profile", JSON.stringify(data.roleData));
      setRole(data.roleData.role as UserRole || null);
      setRoleData(data.roleData);
      setTier(data.roleData.tier as SubscriptionTier || "free");
    } else {
      localStorage.removeItem("mm_profile");
      setRole(null);
      setRoleData(null);
      setTier("free");
    }

    setUser(data.user);
    setLoading(false);
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem("app_sidebar_role");
    localStorage.removeItem("mm_session");
    localStorage.removeItem("mm_profile");
    setSession(null);
    setUser(null);
    setRole(null);
    setRoleData(null);
    setTier(null);
    setLoading(false);
    navigate("/login", { replace: true });
  }, [navigate]);

  useEffect(() => {
    const handleExpiredSession = () => signOut();
    window.addEventListener("mm:auth-expired", handleExpiredSession);
    return () => window.removeEventListener("mm:auth-expired", handleExpiredSession);
  }, [signOut]);

  const refreshAuth = useCallback(async () => {
    await refetch();
  }, [refetch]);

  useEffect(() => {
    if (!localStorage.getItem("mm_session")) {
      setLoading(false);
      return;
    }

    if (authData) {
      const currentSession = readStoredSession();
      const rData = authData.roleData;
      if (currentSession) {
        setSession((previous) => previous?.access_token === currentSession.access_token ? previous : currentSession);
        setUser(currentSession.user || null);
      }
      localStorage.setItem("mm_profile", JSON.stringify(rData));

      if (rData?.is_active === false && rData.role !== "admin") {
        signOut();
        return;
      }

      setRole(rData?.role as UserRole || null);
      setRoleData(rData || null);
      setTier(rData?.tier as SubscriptionTier || "free");
      setLoading(false);
    } else if (authQueryError) {
      if ((authQueryError as any).status === 401) {
        signOut();
        return;
      }
      setLoading(false);
    } else if (!authQueryLoading) {
      setLoading(false);
    }
  }, [authData, authQueryLoading, authQueryError, signOut]);

  const hasAccess = useCallback((allowedRoles: UserRole[]) => {
    return role ? allowedRoles.includes(role) : false;
  }, [role]);

  return (
    <AuthContext.Provider value={{ user, session, role, roleData, tier, loading, signOut, login, refreshAuth, hasAccess }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}

export function isCliente(role: UserRole): boolean {
  return role === "cliente" || role === "cliente_saas" || role === "cliente_white_label";
}
