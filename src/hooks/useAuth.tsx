import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";
import { useMe } from "./useMe";

type UserRole = "admin" | "funcionario" | "cliente" | "cliente_saas" | null;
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
    const s = localStorage.getItem("mm_session");
    return s ? JSON.parse(s) : null;
  });
  const [user, setUser] = useState<User | null>(() => {
    const s = localStorage.getItem("mm_session");
    return s ? JSON.parse(s)?.user || null : null;
  });
  const [roleData, setRoleData] = useState<any>(() => {
    const p = localStorage.getItem("mm_profile");
    return p ? JSON.parse(p) : null;
  });
  const [role, setRole] = useState<UserRole>(() => {
    const p = localStorage.getItem("mm_profile");
    return p ? JSON.parse(p)?.role || null : null;
  });
  const [tier, setTier] = useState<SubscriptionTier>(() => {
    const p = localStorage.getItem("mm_profile");
    return p ? JSON.parse(p)?.tier || "free" : null;
  });
  const [loading, setLoading] = useState(() => !localStorage.getItem("mm_session"));
  const navigate = useNavigate();

  const { data: authData, isLoading: authQueryLoading, error: authQueryError, refetch } = useMe();

  const login = useCallback((data: { session: any, user: any, roleData: any }) => {
    console.log("[AuthProvider] Internal login state update:", data.roleData?.role);
    localStorage.setItem('mm_session', JSON.stringify(data.session));
    localStorage.setItem('mm_profile', JSON.stringify(data.roleData));
    setSession(data.session);
    setUser(data.user);
    setRole(data.roleData?.role as UserRole || null);
    setRoleData(data.roleData || null);
    setTier(data.roleData?.tier as SubscriptionTier || "free");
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
      console.log("[AuthProvider] Updating profile from useMe hook");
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
  return role === 'cliente' || role === 'cliente_saas';
}
