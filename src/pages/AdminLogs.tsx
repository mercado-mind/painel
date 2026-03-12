import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { 
  Terminal,
  ShieldCheck,
  Search,
  Filter,
  RefreshCw,
  Trash2,
  Loader2,
  AlertTriangle,
  Info,
  CheckCircle,
  Clock
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function AdminLogs() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterLevel, setFilterLevel] = useState("all");

  useEffect(() => {
    loadLogs();
  }, []);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const { data, error } = await (supabase.from('system_logs' as any) as any)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      
      if (!error) setLogs(data || []);
    } catch (error) {
      console.error("Erro ao carregar logs:", error);
    } finally {
      setLoading(false);
    }
  };

  const clearLogs = async () => {
    if (!confirm("Tem certeza que deseja limpar todos os logs do sistema?")) return;
    try {
        await (supabase.from('system_logs' as any) as any).delete().neq('id', '0');
        loadLogs();
    } catch (e) {
        console.error(e);
    }
  };

  const filteredLogs = logs.filter(log => {
    const matchesSearch = log.message.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = filterLevel === "all" || log.level === filterLevel;
    return matchesSearch && matchesFilter;
  });

  return (
    <div className="admin-theme min-h-screen bg-background p-8 font-sans">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-10">
          <div>
            <h1 className="text-3xl font-black text-foreground tracking-tighter flex items-center gap-3">
              <Terminal className="text-primary h-8 w-8" />
              MONITOR DE <span className="text-primary">BACKEND</span>
            </h1>
            <p className="text-muted-foreground text-xs font-mono uppercase tracking-widest mt-1">
              Fluxo de Eventos e Erros do Servidor
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={loadLogs} className="border-primary/20 hover:bg-primary/10">
                <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                Sincronizar
            </Button>
            <Button variant="outline" size="sm" onClick={clearLogs} className="border-red-500/20 text-red-500 hover:bg-red-500/10">
                <Trash2 className="h-4 w-4 mr-2" />
                Limpar Logs
            </Button>
          </div>
        </div>

        {/* Filtros */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className="md:col-span-2 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input 
                    placeholder="Buscar nos detalhes do log..." 
                    className="pl-10 bg-card border-primary/20"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
            </div>
            <div className="flex gap-2 h-full">
                {['all', 'info', 'warn', 'error'].map((level) => (
                    <Button
                        key={level}
                        variant={filterLevel === level ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setFilterLevel(level)}
                        className={`flex-1 text-[10px] uppercase font-bold ${
                            filterLevel === level && level === 'error' ? 'bg-red-500 hover:bg-red-600' :
                            filterLevel === level && level === 'warn' ? 'bg-amber-500 hover:bg-amber-600 border-none text-black' :
                            ''
                        }`}
                    >
                        {level === 'all' ? 'Tudo' : level}
                    </Button>
                ))}
            </div>
        </div>

        {/* Terminal Layout */}
        <Card className="bg-black/40 border-primary/20 backdrop-blur-md overflow-hidden min-h-[600px] flex flex-col">
            <CardHeader className="border-b border-primary/10 py-3 flex flex-row items-center justify-between">
                <div className="flex gap-1.5">
                    <div className="h-3 w-3 rounded-full bg-red-500/40" />
                    <div className="h-3 w-3 rounded-full bg-amber-500/40" />
                    <div className="h-3 w-3 rounded-full bg-emerald-500/40" />
                </div>
                <span className="text-[10px] font-mono text-muted-foreground tracking-tighter uppercase">
                    stdout / stderr stream
                </span>
            </CardHeader>
            <CardContent className="p-0 flex-1 flex flex-col">
                <div className="flex-1 overflow-auto p-4 font-mono text-[12px] leading-relaxed">
                    {loading && logs.length === 0 ? (
                        <div className="flex items-center justify-center h-full opacity-30">
                            <Loader2 className="h-8 w-8 animate-spin" />
                        </div>
                    ) : filteredLogs.length === 0 ? (
                        <div className="h-full flex items-center justify-center opacity-30 italic">
                            [ Nenhum log correspondente encontrado no buffer ]
                        </div>
                    ) : filteredLogs.map((log, i) => (
                        <div key={i} className={`flex gap-4 border-l-2 pl-3 py-1 mb-1 transition-colors hover:bg-white/5 ${
                            log.level === 'error' ? 'border-red-500 text-red-400' :
                            log.level === 'warn' ? 'border-amber-500 text-amber-300' :
                            'border-emerald-500 text-emerald-400'
                        }`}>
                            <span className="text-muted-foreground whitespace-nowrap opacity-50 shrink-0">
                                {new Date(log.created_at).toLocaleString('pt-BR')}
                            </span>
                            <span className={`uppercase font-black text-[10px] w-12 shrink-0 ${
                                log.level === 'error' ? 'text-red-500' : 
                                log.level === 'warn' ? 'text-amber-500' : 
                                'text-emerald-500'
                            }`}>
                                {log.level}
                            </span>
                            <span className="text-white/90">
                                {log.message}
                            </span>
                        </div>
                    ))}
                    <div className="flex items-center gap-2 text-primary/40 mt-4 border-t border-primary/5 pt-4">
                        <Clock className="h-3 w-3 animate-pulse" />
                        <span>Aguardando novos eventos...</span>
                    </div>
                </div>
            </CardContent>
        </Card>
      </div>
    </div>
  );
}
