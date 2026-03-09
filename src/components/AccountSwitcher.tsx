import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { invokeFunction } from "@/lib/supabaseClient";
import { Check, ChevronDown, User, RefreshCw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

import { useAccountSelection } from "@/hooks/useAccountSelection";

interface MLAccount {
  owner_id: string;
  ml_user_id: string;
  ml_user_data: any;
  client_name?: string | null;
  tax_rate?: number | null;
}

interface AccountSwitcherProps {
  onAccountChange?: (ownerId: string) => void;
  currentOwnerId?: string | null;
  variant?: 'default' | 'sidebar';
}

export function AccountSwitcher({ onAccountChange, currentOwnerId: propOwnerId, variant = 'default' }: AccountSwitcherProps) {
  const { selectedOwnerId, setSelectedAccount } = useAccountSelection();
  const currentOwnerId = propOwnerId || selectedOwnerId;
  const handleChange = onAccountChange || setSelectedAccount;

  const [accounts, setAccounts] = useState<MLAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    const checkAuthAndFetch = async () => {
      const sessionStr = localStorage.getItem('mm_session');
      if (sessionStr) {
        fetchAccounts();
      } else {
        setLoading(false);
      }
    };
    checkAuthAndFetch();
  }, []);

  // Recarregar contas quando a visibilidade da página mudar ou quando clientes forem atualizados
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const sessionStr = localStorage.getItem('mm_session');
        if (sessionStr) fetchAccounts();
      }
    };

    const handleClientsUpdated = () => {
      console.log('[AccountSwitcher] Clients updated event received, refetching accounts...');
      fetchAccounts();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('clients-updated', handleClientsUpdated);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('clients-updated', handleClientsUpdated);
    };
  }, []);

  const fetchAccounts = async () => {
    try {
      const sessionStr = localStorage.getItem('mm_session');
      if (!sessionStr) {
        setAccounts([]);
        setLoading(false);
        return;
      }

      const { apiRequest } = await import("@/lib/api");
      const data = await apiRequest("/api/ml/accounts");

      const accounts = data?.accounts || [];
      setAccounts(accounts);

      // Se houver contas e nenhuma selecionada, seleciona a primeira
      if (accounts.length > 0 && !currentOwnerId && handleChange) {
        handleChange(accounts[0].owner_id);
      }
    } catch (error: any) {
      if (
        error.message?.includes('Sessão expirada') ||
        error.message?.includes('Não autenticado') ||
        error.message?.includes('401')
      ) {
        setAccounts([]);
        return;
      }
      console.error("[AccountSwitcher] Error fetching accounts:", error);
      // Apenas mostra toast para erros não relacionados à autenticação
      if (!error.message?.includes('Sessão') && !error.message?.includes('autenticado')) {
        toast({
          title: "Erro",
          description: "Falha ao carregar contas disponíveis",
          variant: "destructive",
        });
      }
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  };

  const getAccountName = (account: MLAccount) => {
    // Priorizar client_name definido pelo usuário
    if (account.client_name) {
      return account.client_name;
    }
    // Fallback para dados do ML
    if (account.ml_user_data?.nickname) {
      return account.ml_user_data.nickname;
    }
    if (account.ml_user_data?.first_name && account.ml_user_data?.last_name) {
      return `${account.ml_user_data.first_name} ${account.ml_user_data.last_name}`;
    }
    return `Conta ${account.ml_user_id}`;
  };

  const currentAccount = accounts.find(acc => acc.owner_id === currentOwnerId);

  if (loading) {
    return (
      <Button variant="outline" size="sm" disabled className={cn("gap-2", variant === 'sidebar' ? "w-full bg-transparent border-none text-white/50" : "")}>
        <RefreshCw className="h-4 w-4 animate-spin" />
        Carregando...
      </Button>
    );
  }

  if (accounts.length === 0) {
    return (
      <Button variant={variant === 'sidebar' ? "ghost" : "outline"} size="sm" disabled className={cn("gap-2", variant === 'sidebar' ? "w-full justify-start px-2 text-white/50 border-none" : "")}>
        <User className="h-4 w-4" />
        Nenhuma conta Full
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={variant === 'sidebar' ? "ghost" : "outline"}
          size="sm"
          className={cn(
            "gap-2 h-9",
            variant === 'sidebar' ? "w-full justify-between px-2 text-white hover:bg-white/10 hover:text-white border-none" : "max-w-[180px]"
          )}
        >
          <div className="flex items-center gap-2 truncate">
            <User className={cn("h-4 w-4 flex-shrink-0", variant === 'sidebar' ? "text-blue-300" : "text-slate-400")} />
            <span className="truncate text-sm font-bold">
              {currentAccount ? getAccountName(currentAccount) : "Selecionar Conta"}
            </span>
          </div>
          <ChevronDown className="h-3 w-3 opacity-50 flex-shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={variant === 'sidebar' ? "start" : "end"} className="w-[220px] max-h-[300px] overflow-y-auto overflow-x-hidden">
        <DropdownMenuLabel className="text-xs font-bold uppercase tracking-widest text-slate-400">Sua Conta</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {accounts.map((account) => (
          <DropdownMenuItem
            key={account.owner_id}
            onClick={() => handleChange(account.owner_id)}
            className="flex items-center justify-between cursor-pointer py-2 px-3 focus:bg-blue-50"
          >
            <span className={cn(
              "font-bold text-sm truncate max-w-[160px]",
              currentOwnerId === account.owner_id ? "text-blue-600" : "text-slate-700"
            )}>
              {getAccountName(account)}
            </span>
            {currentOwnerId === account.owner_id && (
              <Check className="h-4 w-4 text-blue-600 flex-shrink-0" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
