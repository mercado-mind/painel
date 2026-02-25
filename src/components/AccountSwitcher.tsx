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
import { Check, ChevronDown, User } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface MLAccount {
  owner_id: string;
  ml_user_id: string;
  ml_user_data: any;
  client_name?: string | null;
  tax_rate?: number | null;
}

interface AccountSwitcherProps {
  onAccountChange: (ownerId: string) => void;
  currentOwnerId: string | null;
}

export function AccountSwitcher({ onAccountChange, currentOwnerId }: AccountSwitcherProps) {
  const [accounts, setAccounts] = useState<MLAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    const checkAuthAndFetch = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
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
        fetchAccounts();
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
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setAccounts([]);
        setLoading(false);
        return;
      }

      const { apiRequest } = await import("@/lib/api");
      const data = await apiRequest("/api/ml/accounts");

      const accounts = data?.accounts || [];
      setAccounts(accounts);

      // Se houver contas e nenhuma selecionada, seleciona a primeira
      if (accounts.length > 0 && !currentOwnerId) {
        onAccountChange(accounts[0].owner_id);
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
      <Button variant="outline" size="sm" disabled>
        Carregando...
      </Button>
    );
  }

  if (accounts.length === 0) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 h-9">
          <User className="h-4 w-4" />
          <span className="max-w-[120px] truncate text-sm">
            {currentAccount ? getAccountName(currentAccount) : "Conta"}
          </span>
          <ChevronDown className="h-3 w-3 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[220px] max-h-[300px] overflow-y-auto overflow-x-hidden">
        <DropdownMenuLabel className="text-xs">Contas</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {accounts.map((account) => (
          <DropdownMenuItem
            key={account.owner_id}
            onClick={() => onAccountChange(account.owner_id)}
            className="flex items-center justify-between cursor-pointer py-2"
          >
            <span className="font-medium text-sm truncate max-w-[150px]">
              {getAccountName(account)}
            </span>
            {currentOwnerId === account.owner_id && (
              <Check className="h-3 w-3 text-primary flex-shrink-0" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
