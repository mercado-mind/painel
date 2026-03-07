import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

type UserRole = "admin" | "funcionario" | "cliente" | "cliente_asaas" | null;
type SubscriptionTier = "free" | "pro" | "full" | null;

// Helper para verificar se é qualquer tipo de cliente (gestão ou SaaS)
export function isCliente(role: UserRole): boolean {
  return role === 'cliente' || role === 'cliente_asaas';
}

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

            let currentTier: SubscriptionTier = "free";
            if (subData?.tier === 'pro' || subData?.tier === 'full') {
              const now = new Date();
              const periodEnd = subData.current_period_end ? new Date(subData.current_period_end) : null;
              const failureDate = subData.billing_failure_date ? new Date(subData.billing_failure_date) : null;

              // Lógica CTO: Ativo se:
              // 1. Status 'active' ou 'trialing'
              // 2. Status 'canceled' mas ainda dentro do prazo pago
              // 3. Status 'past_due' mas dentro da tolerância de 5 dias
              // 4. Clientes 'full' (gestão) geralmente são 'active' direto no banco
              const isActive = subData.status === 'active' || subData.status === 'trialing';
              const isCanceledButValid = subData.status === 'canceled' && periodEnd && periodEnd > now;

              let isGracePeriod = false;
              if (subData.status === 'past_due' && failureDate) {
                const diffDays = Math.floor((now.getTime() - failureDate.getTime()) / (1000 * 60 * 60 * 24));
                isGracePeriod = diffDays <= 5;
              }

              if (isActive || isCanceledButValid || isGracePeriod) {
                currentTier = subData.tier as SubscriptionTier;
              }
            }

            setTier(currentTier);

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

        let currentTier: SubscriptionTier = "free";
        if (subData?.tier === 'pro' || subData?.tier === 'full') {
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

          if (isActive || isCanceledButValid || isGracePeriod) {
            currentTier = subData.tier as SubscriptionTier;
          }
        }

        setTier(currentTier);
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    localStorage.removeItem("app_sidebar_role");
    await supabase.auth.signOut();
    navigate("/login");
  };

  // Auto-redirect clients to allowed pages only
  useEffect(() => {
    if (!loading && isCliente(role)) {
      const currentPath = window.location.pathname;

      // Controle de acesso por tier (Gestão = 'full')
      const restrictedTierPaths = ["/dashboard", "/planos"];
      const isRestrictedForTier = restrictedTierPaths.some(p => currentPath === p || currentPath.startsWith(p + "/"));

      if (isRestrictedForTier && tier !== 'full') {
        console.log("Redirecionando por restrição de tier:", currentPath);
        navigate("/overview", { replace: true });
        return;
      }

      const allowedPaths = [
        "/pricing",
        "/dashboard",
        "/planos",
        "/metrics",
        "/overview",
        "/robot-test",
        "/settings",
        "/checkout",
        "/autorizar-ml",
        "/mlb/callback"
      ];
      const isAllowed = allowedPaths.includes(currentPath) ||
        currentPath.startsWith("/planos/") ||
        currentPath.startsWith("/pesquisa-mercado/");

      if (!isAllowed) {
        console.log("Redirecionando por restrição de role:", currentPath);
        navigate("/pricing", { replace: true });
      }
    }
  }, [loading, role, tier, navigate]);

  const hasAccess = (allowedRoles: UserRole[]) => {
    return role && allowedRoles.includes(role);
  };

  return { user, session, role, tier, loading, signOut, hasAccess };
}
