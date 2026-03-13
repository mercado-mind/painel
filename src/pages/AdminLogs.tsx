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
    <div className="min-h-screen bg-slate-50/50 p-6 font-sans">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-[#124675] tracking-tight flex items-center gap-3">
              <Terminal className="text-primary h-6 w-6" />
              Monitor de Backend
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Fluxo de Eventos e Erros em Tempo Real
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={loadLogs} className="bg-white border-slate-200">
                <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                Sincronizar
            </Button>
            <Button variant="outline" size="sm" onClick={clearLogs} className="bg-white border-red-100 text-red-600 hover:bg-red-50">
                <Trash2 className="h-4 w-4 mr-2" />
                Limpar Logs
            </Button>
          </div>
        </div>

        {/* Filtros */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
            <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input 
                    placeholder="Buscar nos detalhes do log..." 
                    className="pl-10 bg-white border-slate-200"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
            </div>
            <div className="flex gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                {['all', 'info', 'warn', 'error'].map((level) => (
                    <Button
                        key={level}
                        variant={filterLevel === level ? 'default' : 'ghost'}
                        size="sm"
                        onClick={() => setFilterLevel(level)}
                        className={`text-[11px] uppercase font-bold h-8 px-3 ${
                            filterLevel === level ? 'bg-white text-[#124675] shadow-sm hover:bg-white' : 'text-slate-500 hover:bg-slate-200'
                        }`}
                    >
                        {level === 'all' ? 'Tudo' : level}
                    </Button>
                ))}
            </div>
        </div>

        {/* List Layout */}
        <Card className="shadow-sm border-slate-200/60 overflow-hidden flex flex-col min-h-[600px]">
            <CardHeader className="border-b border-slate-100 py-3 flex flex-row items-center justify-between bg-white">
                <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-emerald-500" />
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-widest">Global Event Stream</span>
                </div>
                <Badge variant="outline" className="text-[10px] font-mono text-slate-400">
                    Live Updates
                </Badge>
            </CardHeader>
            <CardContent className="p-0 flex-1 flex flex-col bg-white">
                <div className="flex-1 overflow-auto p-0 font-mono text-[13px]">
                    {loading && logs.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-96 opacity-30 gap-3">
                            <Loader2 className="h-8 w-8 animate-spin" />
                            <span className="text-xs font-bold uppercase">Carregando Fluxo...</span>
                        </div>
                    ) : filteredLogs.length === 0 ? (
                        <div className="h-96 flex items-center justify-center opacity-30 italic">
                            [ Nenhum log correspondente encontrado no buffer ]
                        </div>
                    ) : (
                      <table className="w-full">
                        <thead className="bg-slate-50 border-b border-slate-100 italic text-slate-400 text-[11px] uppercase">
                          <tr>
                            <th className="px-4 py-2 text-left font-medium w-48">Timestamp</th>
                            <th className="px-4 py-2 text-left font-medium w-24">Nível</th>
                            <th className="px-4 py-2 text-left font-medium">Mensagem</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {filteredLogs.map((log, i) => (
                              <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                                  <td className="px-4 py-2 text-slate-400 whitespace-nowrap text-[11px]">
                                      {new Date(log.created_at).toLocaleString('pt-BR')}
                                  </td>
                                  <td className="px-4 py-2 capitalize">
                                      <Badge variant="outline" className={`text-[9px] font-black uppercase tracking-tighter ${
                                          log.level === 'error' ? 'border-red-200 text-red-600 bg-red-50' :
                                          log.level === 'warn' ? 'border-amber-200 text-amber-600 bg-amber-50' :
                                          'border-emerald-200 text-emerald-600 bg-emerald-50'
                                      }`}>
                                          {log.level}
                                      </Badge>
                                  </td>
                                  <td className="px-4 py-2 text-slate-700 font-medium">
                                      {log.message}
                                  </td>
                              </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    <div className="flex items-center gap-2 text-slate-300 p-6 border-t border-slate-50">
                        <Clock className="h-3 w-3 animate-pulse" />
                        <span className="text-[11px] font-bold uppercase tracking-widest">Aguardando novos eventos...</span>
                    </div>
                </div>
            </CardContent>
        </Card>
      </div>
    </div>
  );
}
