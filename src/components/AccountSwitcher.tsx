import { useState, useEffect, useDeferredValue, useMemo } from "react";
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
import { Check, ChevronDown, User, RefreshCw, Search } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

import { useAccountSelection } from "@/hooks/useAccountSelection";
import { useMLAccounts } from "@/hooks/useMLAccounts";
import { useAuth } from "@/hooks/useAuth";

interface MLAccount {
  owner_id: string;
  ml_user_id: string;
  ml_user_data: any;
  client_name?: string | null;
  tax_rate?: number | null;
  role?: string;
}

interface AccountSwitcherProps {
  onAccountChange?: (ownerId: string, mlUserId?: string) => void;
  currentOwnerId?: string | null;
  variant?: 'default' | 'sidebar';
}

export function AccountSwitcher({ onAccountChange, currentOwnerId: propOwnerId, variant = 'default' }: AccountSwitcherProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const { selectedOwnerId, selectedMLUserId, setSelectedAccount } = useAccountSelection();
  const currentOwnerId = propOwnerId || selectedOwnerId;
  const handleChange = onAccountChange || setSelectedAccount;

  const { role: userRole } = useAuth();
  const { data: accountsData, isLoading: loading } = useMLAccounts();
  // Filtrar somente contas com ml_user_id válido (excluir clientes sem conexão ML)
  // E filtrar somente role 'cliente' se for funcionário
  const accounts = (accountsData?.accounts || [])
    .filter(acc => acc.ml_user_id && acc.ml_user_id !== 'null')
    .filter(acc => acc.is_active !== false) // seletor mostra só contas ativas (inativos ficam na gestão de clientes)
    .filter(acc => userRole !== 'funcionario' || acc.role === 'cliente');

  const visibleAccounts = useMemo(() => {
    const query = deferredSearchTerm.trim().toLocaleLowerCase("pt-BR");
    if (!query || userRole !== "funcionario") return accounts;
    return accounts.filter((account) => [
      account.client_name,
      account.ml_user_data?.nickname,
      account.ml_user_data?.first_name,
      account.ml_user_data?.last_name,
      account.ml_user_data?.email,
    ].some((value) => String(value || "").toLocaleLowerCase("pt-BR").includes(query)));
  }, [accounts, deferredSearchTerm, userRole]);

  useEffect(() => {
    // Se houver contas e nenhuma selecionada, seleciona a primeira
    if (accounts.length > 0 && !currentOwnerId && handleChange) {
      handleChange(accounts[0].owner_id, accounts[0].ml_user_id);
    }
    // Se a conta selecionada não existir entre as contas válidas, limpar a seleção
    if (currentOwnerId && accounts.length >= 0) {
      const isValid = accounts.some(acc => acc.owner_id === currentOwnerId);
      if (!isValid && accounts.length === 0) {
        // sem contas válidas, limpar seleção
        setSelectedAccount(null, null);
      } else if (!isValid && accounts.length > 0) {
        // conta selecionada não é válida, selecionar a primeira válida
        handleChange(accounts[0].owner_id, accounts[0].ml_user_id);
      }
    }
  }, [accounts, currentOwnerId]);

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
    return `Conta ${account.ml_user_id}` || 'Conta sem nome';
  };

  const currentAccount = accounts.find(acc => acc.owner_id === currentOwnerId && acc.ml_user_id === selectedMLUserId) ||
    accounts.find(acc => acc.owner_id === currentOwnerId);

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
        Nenhuma conta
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
            <User className={cn("h-4 w-4 flex-shrink-0", variant === 'sidebar' ? "text-blue-500" : "text-slate-400")} />
            <span className="truncate text-sm font-bold">
              {currentAccount ? getAccountName(currentAccount) : "Selecionar Conta"}
            </span>
          </div>
          <ChevronDown className="h-3 w-3 opacity-50 flex-shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={variant === 'sidebar' ? "start" : "end"} className="w-[220px] max-h-[300px] overflow-y-auto overflow-x-hidden">
        <DropdownMenuLabel className="text-xs font-bold uppercase tracking-widest text-slate-400">Sua Conta</DropdownMenuLabel>
        {userRole === "funcionario" && (
          <div className="relative px-2 pb-2" onKeyDown={(event) => event.stopPropagation()}>
            <Search className="absolute left-5 top-1/2 h-3.5 w-3.5 -translate-y-[calc(50%+0.25rem)] text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              onClick={(event) => event.stopPropagation()}
              placeholder="Buscar cliente"
              aria-label="Buscar cliente"
              className="h-8 pl-8 text-xs"
            />
          </div>
        )}
        <DropdownMenuSeparator />
        {visibleAccounts.length === 0 && (
          <p className="px-3 py-4 text-center text-xs text-muted-foreground">Nenhum cliente encontrado</p>
        )}
        {visibleAccounts.map((account) => (
          <DropdownMenuItem
            key={account.ml_user_id}
            onClick={() => handleChange(account.owner_id, account.ml_user_id)}
            className="flex items-center justify-between cursor-pointer py-2 px-3 focus:bg-blue-50"
          >
            <span className={cn(
              "font-bold text-sm truncate max-w-[160px]",
              (currentOwnerId === account.owner_id && selectedMLUserId === account.ml_user_id) ? "text-blue-600" : "text-slate-700"
            )}>
              {getAccountName(account)}
            </span>
            {(currentOwnerId === account.owner_id && selectedMLUserId === account.ml_user_id) && (
              <Check className="h-4 w-4 text-blue-600 flex-shrink-0" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
