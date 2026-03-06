import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

type UserRole = "admin" | "funcionario" | "cliente" | null;
type SubscriptionTier = "free" | "pro" | "full" | null;

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<UserRole>(null);
  const [tier, setTier] = useState<SubscriptionTier>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        setSession(session);
        setUser(session?.user ?? null);

        if (session?.user) {
          setTimeout(async () => {
            const { data: roleData } = await (supabase
              .from("user_roles") as any)
              .select("role, is_active")
              .eq("user_id", session.user.id)
              .single();

            if (roleData?.is_active === false && roleData.role !== 'admin') {
              console.warn("Usuário inativo detectado no onAuthStateChange");
              await supabase.auth.signOut();
              navigate("/login");
              return;
            }

            setRole(roleData?.role as UserRole || null);

            // Buscar tier da tabela subscriptions
            const { data: subData } = await (supabase
              .from("subscriptions") as any)
              .select("tier")
              .eq("user_id", session.user.id)
              .eq("status", "active")
              .single();
            setTier((subData?.tier as SubscriptionTier) || "free");

            setLoading(false);
          }, 0);
        } else {
          setRole(null);
          setLoading(false);
        }
      }
    );

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);

      if (session?.user) {
        const { data: roleData } = await (supabase
          .from("user_roles") as any)
          .select("role, is_active")
          .eq("user_id", session.user.id)
          .single();

        if (roleData?.is_active === false && roleData.role !== 'admin') {
          console.warn("Usuário inativo detectado no getSession");
          await supabase.auth.signOut();
          navigate("/login");
          return;
        }

        setRole(roleData?.role as UserRole || null);

        // Buscar tier da tabela subscriptions
        const { data: subData } = await (supabase
          .from("subscriptions") as any)
          .select("tier")
          .eq("user_id", session.user.id)
          .eq("status", "active")
          .single();
        setTier((subData?.tier as SubscriptionTier) || "free");
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate("/login");
  };

  // Auto-redirect clients to allowed pages only
  useEffect(() => {
    if (!loading && role === "cliente") {
      const currentPath = window.location.pathname;
      const allowedPaths = ["/pricing", "/dashboard", "/planos", "/metrics", "/overview", "/robot-test"];

      const isAllowed = allowedPaths.includes(currentPath) || currentPath.startsWith("/planos/");

      if (!isAllowed) {
        console.log("Redirecting cliente to /pricing from:", currentPath);
        navigate("/pricing", { replace: true });
      }
    }
  }, [loading, role, navigate]);

  const hasAccess = (allowedRoles: UserRole[]) => {
    return role && allowedRoles.includes(role);
  };

  return { user, session, role, tier, loading, signOut, hasAccess };
}
