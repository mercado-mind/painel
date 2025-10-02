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
import { Check, ChevronDown, User } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface MLAccount {
  owner_id: string;
  ml_user_id: string;
  ml_user_data: any;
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
    fetchAccounts();
  }, []);

  const fetchAccounts = async () => {
    try {
      const { data, error } = await supabase
        .from("ml_tokens")
        .select("owner_id, ml_user_id, ml_user_data");

      if (error) throw error;

      setAccounts(data || []);
      
      // Se houver contas e nenhuma selecionada, seleciona a primeira
      if (data && data.length > 0 && !currentOwnerId) {
        onAccountChange(data[0].owner_id);
      }
    } catch (error: any) {
      console.error("Erro ao buscar contas:", error);
      toast({
        title: "Erro",
        description: "Falha ao carregar contas disponíveis",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const getAccountName = (account: MLAccount) => {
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
        <Button variant="outline" size="sm" className="gap-2">
          <User className="h-4 w-4" />
          <span className="max-w-[150px] truncate">
            {currentAccount ? getAccountName(currentAccount) : "Selecionar conta"}
          </span>
          <ChevronDown className="h-4 w-4 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[250px]">
        <DropdownMenuLabel>Contas Disponíveis</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {accounts.map((account) => (
          <DropdownMenuItem
            key={account.owner_id}
            onClick={() => onAccountChange(account.owner_id)}
            className="flex items-center justify-between cursor-pointer"
          >
            <div className="flex flex-col">
              <span className="font-medium">{getAccountName(account)}</span>
              <span className="text-xs text-muted-foreground">
                ID: {account.ml_user_id}
              </span>
            </div>
            {currentOwnerId === account.owner_id && (
              <Check className="h-4 w-4 text-primary" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
