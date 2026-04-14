import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";
import { useMe } from "./useMe";

type UserRole = "admin" | "funcionario" | "cliente" | "cliente_saas" | "aluno_white_label" | "cliente_white_label" | null;
type SubscriptionTier = "free" | "pro" | "full" | null;

interface AuthContextType {
  user: User | null;
  session: Session | null;
  role: UserRole;
  roleData: any;
  tier: SubscriptionTier;
  loading: boolean;
  signOut: () => void;
  login: (data: { session: any, user: any, roleData: any }) => void;
  refreshAuth: () => Promise<void>;
  hasAccess: (allowedRoles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => {
    try {
      const s = localStorage.getItem("mm_session");
      if (!s || s === "undefined") return null;
      return JSON.parse(s);
    } catch (e) {
      console.error("Erro ao carregar sessão:", e);
      return null;
    }
  });
  const [user, setUser] = useState<User | null>(() => {
    try {
      const s = localStorage.getItem("mm_session");
      if (!s || s === "undefined") return null;
      return JSON.parse(s)?.user || null;
    } catch (e) {
      return null;
    }
  });
  const [roleData, setRoleData] = useState<any>(() => {
    try {
      const p = localStorage.getItem("mm_profile");
      if (!p || p === "undefined") return null;
      return JSON.parse(p);
    } catch (e) {
      console.error("Erro ao carregar perfil:", e);
      return null;
    }
  });
  const [role, setRole] = useState<UserRole>(() => {
    try {
      const p = localStorage.getItem("mm_profile");
      if (!p || p === "undefined") return null;
      return JSON.parse(p)?.role || null;
    } catch (e) {
      return null;
    }
  });
  const [tier, setTier] = useState<SubscriptionTier>(() => {
    try {
      const p = localStorage.getItem("mm_profile");
      if (!p || p === "undefined") return "free";
      return JSON.parse(p)?.tier || "free";
    } catch (e) {
      return "free";
    }
  });
  const [loading, setLoading] = useState(() => {
    const s = localStorage.getItem("mm_session");
    return !s || s === "undefined";
  });
  const navigate = useNavigate();

  const { data: authData, isLoading: authQueryLoading, error: authQueryError, refetch } = useMe();

  const login = useCallback((data: { session: any, user: any, roleData: any }) => {
    if (data.session) {
      localStorage.setItem('mm_session', JSON.stringify(data.session));
      setSession(data.session);
    }
    
    if (data.roleData) {
      localStorage.setItem('mm_profile', JSON.stringify(data.roleData));
      setRole(data.roleData.role as UserRole || null);
      setRoleData(data.roleData);
      setTier(data.roleData.tier as SubscriptionTier || "free");
    } else {
      localStorage.removeItem('mm_profile');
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
    navigate("/login");
  }, [navigate]);

  const refreshAuth = useCallback(async () => {
    await refetch();
  }, [refetch]);

  useEffect(() => {
    const sessionStr = localStorage.getItem('mm_session');
    if (!sessionStr) {
      setLoading(false);
      return;
    }

    if (authData) {
      const rData = authData.roleData;
      
      // Update local storage too for next time
      // The session is typically managed by Supabase's onAuthStateChange or initial load.
      // This useEffect is primarily for profile data from useMe.
      // If there's a need to explicitly update session here, 'session' state variable should be used.
      // localStorage.setItem('mm_session', JSON.stringify(session)); // Assuming 'session' state is current

      // Salva também o perfil para carregamento instantâneo no AuthProvider
      localStorage.setItem('mm_profile', JSON.stringify(rData));

      if (rData?.is_active === false && rData.role !== 'admin') {
        signOut();
      } else {
        setRole(rData?.role as UserRole || null);
        setRoleData(rData || null);
        setTier(rData?.tier as SubscriptionTier || "free");
      }
      setLoading(false);
    } else if (authQueryError) {
      if ((authQueryError as any).status === 401) {
        signOut();
      }
      setLoading(false);
    } else if (!authQueryLoading) {
      // If we don't have authData and it's not loading anymore, and we don't have a role yet
      // it might mean the session is invalid
      if (!role) {
         setLoading(false);
      } else {
         // Keep existing from localStorage but stop 'visible' loading
         setLoading(false);
      }
    }
  }, [authData, authQueryLoading, authQueryError, signOut, role]);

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
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export function isCliente(role: UserRole): boolean {
  return role === 'cliente' || role === 'cliente_saas' || role === 'cliente_white_label';
}
