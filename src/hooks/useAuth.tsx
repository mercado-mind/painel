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
            const { data: subData } = await (supabase as any)
              .from("subscriptions")
              .select("tier, status, current_period_end, billing_failure_date")
              .eq("user_id", session.user.id)
              .single();

            let isPro = false;
            if (subData?.tier === 'pro') {
              const now = new Date();
              const periodEnd = subData.current_period_end ? new Date(subData.current_period_end) : null;
              const failureDate = subData.billing_failure_date ? new Date(subData.billing_failure_date) : null;

              // Lógica CTO: Ativo se:
              // 1. Status 'active' ou 'trialing'
              // 2. Status 'canceled' mas ainda dentro do prazo pago
              // 3. Status 'past_due' mas dentro da tolerância de 5 dias
              const isActive = subData.status === 'active' || subData.status === 'trialing';
              const isCanceledButValid = subData.status === 'canceled' && periodEnd && periodEnd > now;

              let isGracePeriod = false;
              if (subData.status === 'past_due' && failureDate) {
                const diffDays = Math.floor((now.getTime() - failureDate.getTime()) / (1000 * 60 * 60 * 24));
                isGracePeriod = diffDays <= 5;
              }

              isPro = isActive || isCanceledButValid || isGracePeriod;
            }

            setTier(isPro ? "pro" : "free");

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
        const { data: subData } = await (supabase as any)
          .from("subscriptions")
          .select("tier, status, current_period_end, billing_failure_date")
          .eq("user_id", session.user.id)
          .single();

        let isPro = false;
        if (subData?.tier === 'pro') {
          const now = new Date();
          const periodEnd = subData.current_period_end ? new Date(subData.current_period_end) : null;
          const failureDate = subData.billing_failure_date ? new Date(subData.billing_failure_date) : null;

          const isActive = subData.status === 'active' || subData.status === 'trialing';
          const isCanceledButValid = subData.status === 'canceled' && periodEnd && periodEnd > now;

          let isGracePeriod = false;
          if (subData.status === 'past_due' && failureDate) {
            const diffDays = Math.floor((now.getTime() - failureDate.getTime()) / (1000 * 60 * 60 * 24));
            isGracePeriod = diffDays <= 5;
          }

          isPro = isActive || isCanceledButValid || isGracePeriod;
        }

        setTier(isPro ? "pro" : "free");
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
      const allowedPaths = ["/pricing", "/dashboard", "/planos", "/metrics", "/overview", "/robot-test", "/settings", "/checkout"];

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
