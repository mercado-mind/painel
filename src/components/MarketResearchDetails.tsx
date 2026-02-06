import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, ExternalLink, AlertTriangle, ImageIcon, Printer } from "lucide-react";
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
  market_research_links?: string[];
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8'];

export function MarketResearchDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [research, setResearch] = useState<MarketResearch | null>(null);
  const [pricingList, setPricingList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const handlePrint = () => {
    window.print();
  };

  useEffect(() => {
    if (id) {
      loadResearch();
    }
  }, [id]);

  const loadResearch = async () => {
    try {
      setLoading(true);
      const { apiGet } = await import("@/lib/api");
      const data = await apiGet(`/api/market-research/${id}`);

      if (!data) {
        throw new Error("Pesquisa não encontrada");
      }

      setResearch(data);

      // Carregar dados de precificação
      if (data.mm_ref || data.clickup_task_id) {
        try {
          const params = new URLSearchParams();
          if (data.mm_ref) {
            console.log("Buscando precificação por mm_ref:", data.mm_ref);
            params.append('mm_ref', data.mm_ref);
          } else {
            console.log("Buscando precificação por clickup_task_id (legado):", data.clickup_task_id);
            params.append('clickup_task_id', data.clickup_task_id);
          }

          const pricingData = await apiGet(`/api/market-research/pricing?${params.toString()}`);

          console.log("Resultado precificação API:", pricingData);

          if (pricingData) {
            setPricingList(pricingData);
          }
        } catch (err) {
          console.error("Erro ao buscar precificação:", err);
        }
      } else {
        console.log("Pesquisa sem identificador (mm_ref ou clickup_task_id), pulando busca de precificação.");
      }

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

  // Normalizar acesso aos dados considerando a estrutura aninhada 'data'
  const rootData = research.research_data || {};
  const data = rootData.data || rootData;
  const charts = data.charts || rootData.charts || {};
  const competition = data.competition || {};

  console.log('Root Data:', rootData);
  console.log('Content Data:', data);
  console.log('Charts:', charts);
  console.log('Competition:', competition);

  // Preparar dados para gráficos
  const priceDistribution = charts.priceDistribution;
  const priceDistributionData = priceDistribution
    ? Object.entries(priceDistribution).map(([name, value]) => ({
      name,
      value: Number(value)
    }))
    : [];

  const revenueTop10 = charts.revenueTop10;
  const revenueTop10Data = revenueTop10?.slice(0, 10) || [];

  const marketComposition = charts.marketComposition;
  const marketCompositionData = marketComposition
    ? [
      { name: 'Full', value: marketComposition.full?.count || 0, percentage: marketComposition.full?.percentage },
      { name: 'Catálogo', value: marketComposition.catalog?.count || 0, percentage: marketComposition.catalog?.percentage },
      { name: 'Ads', value: marketComposition.ads?.count || 0, percentage: marketComposition.ads?.percentage }
    ]
    : [];

  const marketResearchLinks = research.market_research_links || rootData.market_research_links;

  return (
    <div className="container mx-auto p-6 space-y-6 print:p-0 print:max-w-none">
      <div className="flex items-center justify-between mb-4 print:hidden">
        <Button variant="ghost" onClick={() => navigate(-1)}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Voltar
        </Button>
        <Button variant="outline" onClick={handlePrint}>
          <Printer className="mr-2 h-4 w-4" />
          Imprimir / Salvar PDF
        </Button>
      </div>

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
        <Card className="bg-primary/5 border-primary/20 shadow-md print:shadow-none print:border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-primary">
              ✨ Análise do Especialista
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-wrap leading-relaxed font-medium text-foreground/90">
              {research.specialist_review}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Insights de Mercado */}
      {data.smartInsight && (
        <Card>
          <CardHeader>
            <CardTitle>Insights de Mercado</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{data.smartInsight}</p>
          </CardContent>
        </Card>
      )}

      {/* Mais vendidos da marca */}
      {marketResearchLinks && marketResearchLinks.length > 0 && (
        <Card className="bg-gradient-to-br from-primary/5 to-transparent border-primary/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ExternalLink className="h-5 w-5 text-primary" />
              Mais vendidos da marca
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {marketResearchLinks.map((link: string, idx: number) => (
                <a
                  key={idx}
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 p-3 rounded-lg border bg-card/50 hover:bg-primary/10 hover:border-primary/30 transition-all group"
                >
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0 group-hover:bg-primary/20 transition-colors">
                    <span className="text-xs font-bold text-primary">{idx + 1}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">Ver Anúncio {idx + 1}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{link}</p>
                  </div>
                  <ExternalLink className="h-4 w-4 ml-auto opacity-50 group-hover:opacity-100 group-hover:text-primary" />
                </a>
              ))}
            </div>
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
            <div className="space-y-4">
              {revenueTop10Data.map((item: any, idx: number) => {
                const maxRevenue = revenueTop10Data[0]?.revenue || 1;
                const percentage = ((item.revenue || 0) / maxRevenue) * 100;

                return (
                  <div key={idx} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2 max-w-[70%]">
                        <Badge variant="outline" className="h-5 w-5 flex items-center justify-center p-0 text-xs shrink-0">
                          {idx + 1}
                        </Badge>
                        <span className="truncate font-medium" title={item.title}>
                          {item.title}
                        </span>
                      </div>
                      <span className="font-bold text-muted-foreground shrink-0">
                        R$ {item.revenue?.toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary/80 rounded-full"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}



      {/* Palavras-chave */}
      {data.marketKeywords && data.marketKeywords.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Palavras-chave do Mercado</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {data.marketKeywords.map((keyword: string, idx: number) => (
                <Badge key={idx} variant="secondary" className="text-sm py-1 px-3">
                  {keyword}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Kits Relevantes */}
      {data.marketKits && data.marketKits.length > 0 && (
        <div>
          <h2 className="text-2xl font-bold mb-4">Kits Relevantes</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {data.marketKits.map((kit: any, idx: number) => (
              <Card key={idx}>
                <CardContent className="p-4 space-y-2">
                  <div className="aspect-square relative rounded-md overflow-hidden bg-muted">
                    {kit.picture ? (
                      <img
                        src={kit.picture}
                        alt={kit.title}
                        className="object-cover w-full h-full"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                        <ImageIcon className="h-8 w-8" />
                      </div>
                    )}
                  </div>
                  <div>
                    <a
                      href={kit.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-xs line-clamp-2 mb-1 hover:underline hover:text-primary transition-colors"
                      title={kit.title}
                    >
                      {kit.title}
                    </a>
                    <p className="text-sm font-bold text-primary">
                      R$ {kit.price?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </p>
                    <div className="flex flex-col gap-0.5 mt-1 text-[10px] text-muted-foreground">
                      <span>{kit.sales} vendas</span>
                      <span>R$ {kit.revenue?.toLocaleString('pt-BR')} fat.</span>
                    </div>
                    {kit.suggestion && (
                      <div className="mt-2 p-1.5 bg-muted rounded text-[10px] text-muted-foreground leading-tight">
                        💡 {kit.suggestion}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Grupos de Similaridade */}
      {data.similarityGroups && data.similarityGroups.length > 0 && (
        <div>
          <h2 className="text-2xl font-bold mb-4">Grupos de Similaridade</h2>
          <div className="space-y-6">
            {data.similarityGroups.map((group: any, idx: number) => {
              // Tentar usar a imagem representativa, se não existir, usar a do primeiro item
              const groupImage = group.representativeImage || group.items?.[0]?.picture;

              return (
                <Card key={idx}>
                  <CardHeader>
                    <CardTitle className="text-lg flex items-center justify-between">
                      <span>{group.representativeTitle}</span>
                      <Badge variant={group.classification === 'Baixa relevância' ? 'secondary' : 'default'}>
                        {group.classification}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-4">
                        <div className="flex items-center gap-4">
                          <div className="h-24 w-24 rounded-md overflow-hidden bg-muted flex-shrink-0 flex items-center justify-center">
                            {groupImage ? (
                              <img
                                src={groupImage}
                                alt="Representante"
                                className="object-cover w-full h-full"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                  e.currentTarget.parentElement?.classList.add('flex', 'items-center', 'justify-center');
                                  const icon = document.createElement('div');
                                  icon.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-image h-8 w-8 text-muted-foreground"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>';
                                  e.currentTarget.parentElement?.appendChild(icon.firstChild!);
                                }}
                              />
                            ) : (
                              <ImageIcon className="h-8 w-8 text-muted-foreground" />
                            )}
                          </div>
                          <div>
                            <p className="text-sm text-muted-foreground mb-1">Média de Preço</p>
                            <p className="text-xl font-bold">
                              R$ {group.avgPrice?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1">
                              {group.count} anúncios neste grupo
                            </p>
                          </div>
                        </div>
                        <div className="p-3 bg-muted/50 rounded-lg text-sm">
                          {group.explanation}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <h4 className="font-medium text-sm text-muted-foreground mb-2">Itens do Grupo</h4>
                        <div className="space-y-2 max-h-48 overflow-y-auto pr-2">
                          {group.items?.map((item: any, itemIdx: number) => (
                            <div key={itemIdx} className="flex items-center gap-2 text-sm p-2 rounded hover:bg-muted">
                              <div className="h-8 w-8 rounded bg-muted overflow-hidden flex-shrink-0">
                                {item.picture && (
                                  <img src={item.picture} alt="" className="object-cover w-full h-full" />
                                )}
                              </div>
                              <a
                                href={item.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 truncate hover:underline"
                              >
                                {item.title}
                              </a>
                              <span className="text-muted-foreground whitespace-nowrap">
                                R$ {item.price?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Precificação do Item */}
      {pricingList.length > 0 && (
        <div className="print:break-before-page space-y-8">
          <h2 className="text-2xl font-bold mb-4">Análise de Precificação ({pricingList.length})</h2>

          {pricingList.map((pricing, index) => (
            <Card key={pricing.id || index} className="border-l-4 border-l-primary">
              <CardHeader>
                <CardTitle className="text-lg flex justify-between items-start gap-4">
                  <span>{pricing.title}</span>
                  <Badge variant="outline" className="whitespace-nowrap">Opção {index + 1}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  {/* Entrada */}
                  <div className="space-y-2">
                    <h3 className="font-semibold text-sm text-muted-foreground">Entrada</h3>
                    <div className="space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span>Preço Venda:</span>
                        <span className="font-medium">R$ {pricing.input_data?.preco?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Custo Produto:</span>
                        <span className="font-medium">R$ {pricing.input_data?.custo?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Imposto ({pricing.input_data?.imposto_percentual?.toFixed(0)}%):</span>
                        <span className="font-medium text-red-500">- R$ {((pricing.input_data?.preco * pricing.input_data?.imposto_percentual) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                      </div>
                    </div>
                  </div>

                  {/* Taxas */}
                  <div className="space-y-2">
                    <h3 className="font-semibold text-sm text-muted-foreground">Taxas Mercado Livre</h3>
                    <div className="space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span>Comissão ({pricing.fees_data?.percentage_fee}%):</span>
                        <span className="font-medium text-red-500">- R$ {pricing.fees_data?.gross_amount?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>
                          {pricing.shipping_data?.taxa_fixa_ml > 0 ? 'Frete fixo:' : 'Frete:'}
                        </span>
                        <span className="font-medium text-red-500">
                          - R$ {(pricing.shipping_data?.taxa_fixa_ml > 0
                            ? pricing.shipping_data?.taxa_fixa_ml
                            : pricing.shipping_data?.valor
                          )?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Resultado */}
                  <div className="space-y-2">
                    <h3 className="font-semibold text-sm text-muted-foreground">Resultado</h3>
                    <div className="space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span>Custo Total:</span>
                        <span className="font-medium text-red-500">R$ {pricing.result_data?.totalCost?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div className="flex justify-between pt-2 border-t">
                        <span>Lucro Líquido:</span>
                        <span className={`font-bold ${pricing.result_data?.lucro_reais >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          R$ {pricing.result_data?.lucro_reais?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Margem:</span>
                        <span className={`font-bold ${pricing.result_data?.margem_percentual >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {pricing.result_data?.margem_percentual?.toFixed(2)}%
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Imagens */}
                  <div className="space-y-2">
                    <h3 className="font-semibold text-sm text-muted-foreground">Imagens do Anúncio</h3>
                    <div className="flex gap-2 overflow-x-auto pb-2">
                      {pricing.images?.map((img: string, idx: number) => (
                        <div key={idx} className="h-16 w-16 rounded bg-muted flex-shrink-0 overflow-hidden border">
                          <img src={img} alt="" className="h-full w-full object-cover" />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
