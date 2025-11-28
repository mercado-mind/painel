import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, ExternalLink, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { 
  PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip, 
  BarChart, Bar, XAxis, YAxis, CartesianGrid 
} from 'recharts';

interface MarketResearch {
  id: string;
  clickup_task_id: string;
  query: string;
  url: string;
  timestamp: string;
  specialist_review: string | null;
  research_data: any;
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8'];

export function MarketResearchDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [research, setResearch] = useState<MarketResearch | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (id) {
      loadResearch();
    }
  }, [id]);

  const loadResearch = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('market_research')
        .select('*')
        .eq('id', id)
        .single();

      if (error) {
        console.error("Error loading research:", error);
        toast.error("Erro ao carregar pesquisa");
        return;
      }

      setResearch(data);
    } catch (error) {
      console.error("Error:", error);
      toast.error("Erro ao carregar pesquisa");
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto p-6 space-y-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!research) {
    return (
      <div className="container mx-auto p-6">
        <Button variant="ghost" onClick={() => navigate(-1)} className="mb-4">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Voltar
        </Button>
        <Card>
          <CardContent className="pt-6 text-center text-muted-foreground">
            <p>Pesquisa não encontrada</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Debug: verificar estrutura dos dados
  console.log('Research data:', research.research_data);
  
  const charts = research.research_data?.charts || research.research_data || {};
  const data = research.research_data?.data || research.research_data || {};
  const competition = data.competition || {};
  
  console.log('Charts:', charts);
  console.log('Data:', data);
  console.log('Competition:', competition);

  // Preparar dados para gráficos
  const priceDistribution = charts.priceDistribution || research.research_data?.priceDistribution;
  const priceDistributionData = priceDistribution
    ? Object.entries(priceDistribution).map(([name, value]) => ({
        name,
        value: Number(value)
      }))
    : [];

  const revenueTop10 = charts.revenueTop10 || research.research_data?.revenueTop10;
  const revenueTop10Data = revenueTop10?.slice(0, 10) || [];

  const marketComposition = charts.marketComposition || research.research_data?.marketComposition;
  const marketCompositionData = marketComposition
    ? [
        { name: 'Full', value: marketComposition.full?.count || 0, percentage: marketComposition.full?.percentage },
        { name: 'Catálogo', value: marketComposition.catalog?.count || 0, percentage: marketComposition.catalog?.percentage },
        { name: 'Ads', value: marketComposition.ads?.count || 0, percentage: marketComposition.ads?.percentage }
      ]
    : [];

  return (
    <div className="container mx-auto p-6 space-y-6">
      <Button variant="ghost" onClick={() => navigate(-1)} className="mb-4">
        <ArrowLeft className="mr-2 h-4 w-4" />
        Voltar
      </Button>

      {/* Header */}
      <div className="space-y-2">
        <h1 className="text-3xl font-bold">{research.query}</h1>
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <span>{new Date(research.timestamp).toLocaleString('pt-BR')}</span>
          <a 
            href={research.url} 
            target="_blank" 
            rel="noopener noreferrer"
            className="text-primary hover:underline flex items-center gap-1"
          >
            Ver no Mercado Livre
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Análise do Especialista */}
      {research.specialist_review && (
        <Card>
          <CardHeader>
            <CardTitle>Análise do Especialista</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap leading-relaxed">{research.specialist_review}</p>
          </CardContent>
        </Card>
      )}

      {/* Análise Geral do Mercado */}
      {marketComposition && (
        <div>
          <h2 className="text-2xl font-bold mb-4">Análise Geral do Mercado</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-6">
                <div className="text-4xl font-bold mb-1">
                  {marketComposition.full?.count || 0}
                </div>
                <div className="text-sm text-muted-foreground uppercase mb-1">
                  Itens Full
                </div>
                <div className="text-sm font-medium text-primary">
                  {marketComposition.full?.percentage || '0%'} da página
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <div className="text-4xl font-bold mb-1">
                  {marketComposition.catalog?.count || 0}
                </div>
                <div className="text-sm text-muted-foreground uppercase mb-1">
                  Itens de Catálogo
                </div>
                <div className="text-sm font-medium text-primary">
                  {marketComposition.catalog?.percentage || '0%'} da página
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <div className="text-4xl font-bold mb-1">
                  {competition?.official?.count || 0}
                </div>
                <div className="text-sm text-muted-foreground uppercase mb-1">
                  Lojas Oficiais
                </div>
                <div className="text-sm font-medium text-primary">
                  {competition?.official?.percent || '0'}% da página
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-6">
                <div className="text-4xl font-bold mb-1">
                  {marketComposition.ads?.count || 0}
                </div>
                <div className="text-sm text-muted-foreground uppercase mb-1">
                  Ads Ativos
                </div>
                <div className="text-sm font-medium text-primary">
                  {marketComposition.ads?.percentage || '0%'} da página
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Análise de Competição */}
      {competition && Object.keys(competition).length > 0 && (
        <div>
          <h2 className="text-2xl font-bold mb-4">Análise de Competição</h2>
          <div className="space-y-3">
            {competition.full && (
              <div 
                className="p-4 rounded-lg border-l-4" 
                style={{ 
                  borderLeftColor: competition.full.color,
                  backgroundColor: `${competition.full.color}10`
                }}
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 mt-0.5 flex-shrink-0" style={{ color: competition.full.color }} />
                  <div className="flex-1">
                    <p className="font-semibold mb-1">{competition.full.level}</p>
                    <p className="text-sm text-muted-foreground">{competition.full.text}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {competition.full.count} anúncios ({competition.full.percent}%)
                    </p>
                  </div>
                </div>
              </div>
            )}
            {competition.catalog && (
              <div 
                className="p-4 rounded-lg border-l-4" 
                style={{ 
                  borderLeftColor: competition.catalog.color,
                  backgroundColor: `${competition.catalog.color}10`
                }}
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 mt-0.5 flex-shrink-0" style={{ color: competition.catalog.color }} />
                  <div className="flex-1">
                    <p className="font-semibold mb-1">{competition.catalog.level}</p>
                    <p className="text-sm text-muted-foreground">{competition.catalog.text}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {competition.catalog.count} anúncios ({competition.catalog.percent}%)
                    </p>
                  </div>
                </div>
              </div>
            )}
            {competition.official && (
              <div 
                className="p-4 rounded-lg border-l-4" 
                style={{ 
                  borderLeftColor: competition.official.color,
                  backgroundColor: `${competition.official.color}10`
                }}
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 mt-0.5 flex-shrink-0" style={{ color: competition.official.color }} />
                  <div className="flex-1">
                    <p className="font-semibold mb-1">{competition.official.level}</p>
                    <p className="text-sm text-muted-foreground">{competition.official.text}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {competition.official.count} anúncios ({competition.official.percent}%)
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Gráficos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Distribuição de Preços */}
        {priceDistributionData.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Distribuição de Preços</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={priceDistributionData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                    outerRadius={80}
                    fill="#8884d8"
                    dataKey="value"
                  >
                    {priceDistributionData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}

        {/* Composição de Mercado */}
        {marketCompositionData.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>FULL x Catálogo x ADS</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={marketCompositionData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip 
                    formatter={(value: any, name: string, props: any) => [
                      `${value} anúncios (${props.payload.percentage})`,
                      name
                    ]}
                  />
                  <Bar dataKey="value" fill="#8884d8">
                    {marketCompositionData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Top 10 Faturamento */}
      {revenueTop10Data.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Concentração de Faturamento (Top 10)</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={400}>
              <BarChart 
                data={revenueTop10Data} 
                layout="vertical"
                margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" />
                <YAxis 
                  dataKey="title" 
                  type="category" 
                  width={200}
                  tick={{ fontSize: 10 }}
                />
                <Tooltip 
                  formatter={(value: any) => [`R$ ${Number(value).toLocaleString('pt-BR')}`, 'Faturamento']}
                />
                <Bar dataKey="revenue" fill="#0088FE" />
              </BarChart>
            </ResponsiveContainer>
            
            <div className="mt-4 space-y-2">
              {revenueTop10Data.map((item: any, idx: number) => (
                <div key={idx} className="flex items-start gap-3 p-2 hover:bg-muted/50 rounded">
                  <Badge variant="secondary" className="mt-1">{idx + 1}</Badge>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="text-sm text-muted-foreground">
                      Faturamento: R$ {item.revenue?.toLocaleString('pt-BR')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
