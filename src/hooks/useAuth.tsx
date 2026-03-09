import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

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
  refreshAuth: () => Promise<void>;
  hasAccess: (allowedRoles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<UserRole>(null);
  const [roleData, setRoleData] = useState<any>(null);
  const [tier, setTier] = useState<SubscriptionTier>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const signOut = useCallback(() => {
    localStorage.removeItem("app_sidebar_role");
    localStorage.removeItem("mm_session");
    setSession(null);
    setUser(null);
    setRole(null);
    setRoleData(null);
    setTier(null);
    navigate("/login");
  }, [navigate]);

  const refreshAuth = useCallback(async () => {
    const sessionStr = localStorage.getItem('mm_session');
    if (!sessionStr) {
      setUser(null);
      setSession(null);
      setRole(null);
      setRoleData(null);
      setTier(null);
      setLoading(false);
      return;
    }

    try {
      const currentSession = JSON.parse(sessionStr);
      setSession(currentSession);
      setUser(currentSession.user || null);

      const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
      const response = await fetch(`${apiUrl}/api/auth/me`, {
        headers: {
          'Authorization': `Bearer ${currentSession.access_token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        const rData = data.roleData;

        if (rData?.is_active === false && rData.role !== 'admin') {
          console.warn("Usuário inativo detectado");
          signOut();
          return;
        }

        setRole(rData?.role as UserRole || null);
        setRoleData(rData || null);
        setTier(rData?.tier as SubscriptionTier || "free");
      } else if (response.status === 401) {
        signOut();
      }
    } catch (error) {
      console.error("Erro ao verificar auth no backend:", error);
    } finally {
      setLoading(false);
    }
  }, [signOut]);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const hasAccess = useCallback((allowedRoles: UserRole[]) => {
    return role ? allowedRoles.includes(role) : false;
  }, [role]);

  return (
    <AuthContext.Provider value={{ user, session, role, roleData, tier, loading, signOut, refreshAuth, hasAccess }}>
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
