import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileSearch, ExternalLink, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';

interface Task {
  id: string;
  name: string;
  status?: {
    status: string;
    color: string;
  };
  tags?: Array<{
    name: string;
    tag_fg: string;
    tag_bg: string;
  }>;
}

interface MarketResearch {
  id: string;
  clickup_task_id: string;
  query: string;
  url: string;
  timestamp: string;
  specialist_review: string | null;
  research_data: any;
}

interface MarketResearchTabProps {
  tasks: Task[];
}

export function MarketResearchTab({ tasks }: MarketResearchTabProps) {
  const [researches, setResearches] = useState<Record<string, MarketResearch>>({});
  const [loading, setLoading] = useState(true);
  const [selectedResearch, setSelectedResearch] = useState<MarketResearch | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Filtrar tarefas com tag "pesquisa de mercado"
  const marketResearchTasks = tasks.filter(task => 
    task.tags?.some(tag => tag.name.toLowerCase().includes("pesquisa de mercado"))
  );

  useEffect(() => {
    loadResearches();
  }, []);

  const loadResearches = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('market_research')
        .select('*');

      if (error) {
        console.error("Error loading market researches:", error);
        toast.error("Erro ao carregar pesquisas");
        return;
      }

      // Criar um mapa de task_id -> research
      const researchMap: Record<string, MarketResearch> = {};
      data?.forEach(research => {
        researchMap[research.clickup_task_id] = research;
      });
      
      setResearches(researchMap);
    } catch (error) {
      console.error("Error loading researches:", error);
      toast.error("Erro ao carregar pesquisas");
    } finally {
      setLoading(false);
    }
  };

  const openResearchDetails = (research: MarketResearch) => {
    setSelectedResearch(research);
    setDetailsOpen(true);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map(i => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-6 w-3/4" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-4 w-full mb-2" />
              <Skeleton className="h-4 w-2/3" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (marketResearchTasks.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6 text-center text-muted-foreground">
          <FileSearch className="mx-auto h-12 w-12 mb-4 opacity-50" />
          <p>Nenhuma tarefa de pesquisa de mercado encontrada</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="space-y-4">
        {marketResearchTasks.map(task => {
          const research = researches[task.id];
          const hasResearch = !!research;

          return (
            <Card key={task.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <CardTitle className="text-lg">{task.name}</CardTitle>
                    <div className="flex gap-2 mt-2">
                      {task.tags?.map((tag, idx) => (
                        <Badge 
                          key={idx} 
                          variant="outline"
                          style={{ 
                            backgroundColor: tag.tag_bg + '20',
                            color: tag.tag_fg,
                            borderColor: tag.tag_bg
                          }}
                        >
                          {tag.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  {task.status && (
                    <Badge 
                      variant="outline"
                      style={{ 
                        backgroundColor: task.status.color + '20',
                        color: task.status.color,
                        borderColor: task.status.color
                      }}
                    >
                      {task.status.status}
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {hasResearch ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <FileSearch className="h-4 w-4" />
                      <span>Pesquisa disponível</span>
                    </div>
                    {research.specialist_review && (
                      <p className="text-sm font-medium">{research.specialist_review}</p>
                    )}
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={() => openResearchDetails(research)}
                    >
                      Ver Pesquisa de Mercado
                    </Button>
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">
                    Pesquisa ainda não disponível
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-4xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>
              {selectedResearch?.specialist_review || "Detalhes da Pesquisa de Mercado"}
            </DialogTitle>
          </DialogHeader>
          <ScrollArea className="h-[60vh]">
            {selectedResearch && (
              <div className="space-y-6 pr-4">
                <div>
                  <h3 className="font-semibold mb-2">Informações Gerais</h3>
                  <div className="space-y-2 text-sm">
                    <p><strong>Título:</strong> {selectedResearch.query}</p>
                    <p className="flex items-center gap-2">
                      <strong>URL:</strong> 
                      <a 
                        href={selectedResearch.url} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="text-primary hover:underline flex items-center gap-1"
                      >
                        Ver no Mercado Livre
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </p>
                    <p><strong>Data:</strong> {new Date(selectedResearch.timestamp).toLocaleString('pt-BR')}</p>
                  </div>
                </div>

                {selectedResearch.specialist_review && (
                  <div>
                    <h3 className="font-semibold mb-2">Análise do Especialista</h3>
                    <p className="text-sm whitespace-pre-wrap">{selectedResearch.specialist_review}</p>
                  </div>
                )}

                {selectedResearch.research_data?.data && (
                  <>
                    {/* Métricas */}
                    {selectedResearch.research_data.data.metrics && (
                      <div>
                        <h3 className="font-semibold mb-2">Métricas</h3>
                        <div className="grid grid-cols-2 gap-4 text-sm">
                          {Object.entries(selectedResearch.research_data.data.metrics)
                            .filter(([key]) => !['total', 'ticketMedio', 'official_stores_ads', 'maiorVendedor'].includes(key))
                            .map(([key, value]) => {
                              let displayKey = key;
                              if (key === 'fullCount') displayKey = 'Itens Full';
                              else if (key === 'officialCount') displayKey = 'Lojas oficiais';
                              else if (key === 'adsCount') displayKey = 'Ads ativo';
                              
                              return (
                                <div key={key} className="p-3 bg-muted rounded-lg">
                                  <p className="font-medium">{displayKey}</p>
                                  <p className="text-lg">{String(value)}</p>
                                </div>
                              );
                            })}
                          {selectedResearch.research_data.data.competition?.catalog && (
                            <div className="p-3 bg-muted rounded-lg">
                              <p className="font-medium">Total de Catálogo</p>
                              <p className="text-lg">{selectedResearch.research_data.data.competition.catalog.count}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Análise de Competição */}
                    {selectedResearch.research_data.data.competition && (
                      <div>
                        <h3 className="font-semibold mb-2">Análise de Competição</h3>
                        <div className="space-y-3">
                          {selectedResearch.research_data.data.competition.full && (
                            <div 
                              className="p-4 rounded-lg border-l-4" 
                              style={{ 
                                borderLeftColor: selectedResearch.research_data.data.competition.full.color,
                                backgroundColor: `${selectedResearch.research_data.data.competition.full.color}10`
                              }}
                            >
                              <div className="flex items-start gap-2">
                                <AlertTriangle className="h-5 w-5 mt-0.5" style={{ color: selectedResearch.research_data.data.competition.full.color }} />
                                <div className="flex-1">
                                  <p className="font-semibold text-sm mb-1">{selectedResearch.research_data.data.competition.full.level}</p>
                                  <p className="text-sm">{selectedResearch.research_data.data.competition.full.text}</p>
                                  <p className="text-xs text-muted-foreground mt-1">
                                    {selectedResearch.research_data.data.competition.full.count} anúncios ({selectedResearch.research_data.data.competition.full.percent}%)
                                  </p>
                                </div>
                              </div>
                            </div>
                          )}
                          {selectedResearch.research_data.data.competition.catalog && (
                            <div 
                              className="p-4 rounded-lg border-l-4" 
                              style={{ 
                                borderLeftColor: selectedResearch.research_data.data.competition.catalog.color,
                                backgroundColor: `${selectedResearch.research_data.data.competition.catalog.color}10`
                              }}
                            >
                              <div className="flex items-start gap-2">
                                <AlertTriangle className="h-5 w-5 mt-0.5" style={{ color: selectedResearch.research_data.data.competition.catalog.color }} />
                                <div className="flex-1">
                                  <p className="font-semibold text-sm mb-1">{selectedResearch.research_data.data.competition.catalog.level}</p>
                                  <p className="text-sm">{selectedResearch.research_data.data.competition.catalog.text}</p>
                                  <p className="text-xs text-muted-foreground mt-1">
                                    {selectedResearch.research_data.data.competition.catalog.count} anúncios ({selectedResearch.research_data.data.competition.catalog.percent}%)
                                  </p>
                                </div>
                              </div>
                            </div>
                          )}
                          {selectedResearch.research_data.data.competition.official && (
                            <div 
                              className="p-4 rounded-lg border-l-4" 
                              style={{ 
                                borderLeftColor: selectedResearch.research_data.data.competition.official.color,
                                backgroundColor: `${selectedResearch.research_data.data.competition.official.color}10`
                              }}
                            >
                              <div className="flex items-start gap-2">
                                <AlertTriangle className="h-5 w-5 mt-0.5" style={{ color: selectedResearch.research_data.data.competition.official.color }} />
                                <div className="flex-1">
                                  <p className="font-semibold text-sm mb-1">{selectedResearch.research_data.data.competition.official.level}</p>
                                  <p className="text-sm">{selectedResearch.research_data.data.competition.official.text}</p>
                                  <p className="text-xs text-muted-foreground mt-1">
                                    {selectedResearch.research_data.data.competition.official.count} anúncios ({selectedResearch.research_data.data.competition.official.percent}%)
                                  </p>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Visualização Inteligente do Mercado */}
                    {(selectedResearch.research_data.data.priceDistribution || 
                      selectedResearch.research_data.data.revenueTop10 || 
                      selectedResearch.research_data.data.marketComposition) && (
                      <div>
                        <h3 className="font-semibold mb-4 text-lg">Visualização Inteligente do Mercado</h3>
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                          {/* Distribuição de Preços */}
                          {selectedResearch.research_data.data.priceDistribution && (
                            <Card>
                              <CardHeader>
                                <CardTitle className="text-base">Distribuição de Preços</CardTitle>
                              </CardHeader>
                              <CardContent>
                                <div className="space-y-3">
                                  {Object.entries(selectedResearch.research_data.data.priceDistribution).map(([range, count]) => (
                                    <div key={range} className="flex justify-between items-center">
                                      <span className="text-sm">{range}</span>
                                      <Badge variant="secondary">{String(count)} itens</Badge>
                                    </div>
                                  ))}
                                </div>
                              </CardContent>
                            </Card>
                          )}

                          {/* Top 10 Faturamento */}
                          {selectedResearch.research_data.data.revenueTop10 && (
                            <Card>
                              <CardHeader>
                                <CardTitle className="text-base">Concentração de Faturamento (Top 10)</CardTitle>
                              </CardHeader>
                              <CardContent>
                                <div className="space-y-2 max-h-96 overflow-y-auto">
                                  {selectedResearch.research_data.data.revenueTop10.map((item: any, idx: number) => (
                                    <div key={idx} className="flex items-start gap-2 text-xs">
                                      <span className="font-semibold text-primary min-w-6">{idx + 1}.</span>
                                      <div className="flex-1 min-w-0">
                                        <p className="truncate" title={item.title}>{item.title}</p>
                                        <p className="text-muted-foreground">R$ {item.revenue?.toLocaleString('pt-BR')}</p>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </CardContent>
                            </Card>
                          )}

                          {/* Gráfico FULL x Catálogo x ADS */}
                          {selectedResearch.research_data.data.marketComposition && (
                            <Card>
                              <CardHeader>
                                <CardTitle className="text-base">FULL x Catálogo x ADS</CardTitle>
                              </CardHeader>
                              <CardContent>
                                <ResponsiveContainer width="100%" height={200}>
                                  <PieChart>
                                    <Pie
                                      data={[
                                        { 
                                          name: `FULL (${selectedResearch.research_data.data.marketComposition.full.count})`, 
                                          value: selectedResearch.research_data.data.marketComposition.full.count,
                                          percentage: selectedResearch.research_data.data.marketComposition.full.percentage
                                        },
                                        { 
                                          name: `Catálogo (${selectedResearch.research_data.data.marketComposition.catalog.count})`, 
                                          value: selectedResearch.research_data.data.marketComposition.catalog.count,
                                          percentage: selectedResearch.research_data.data.marketComposition.catalog.percentage
                                        },
                                        { 
                                          name: `ADS (${selectedResearch.research_data.data.marketComposition.ads.count})`, 
                                          value: selectedResearch.research_data.data.marketComposition.ads.count,
                                          percentage: selectedResearch.research_data.data.marketComposition.ads.percentage
                                        }
                                      ]}
                                      cx="50%"
                                      cy="50%"
                                      innerRadius={50}
                                      outerRadius={80}
                                      paddingAngle={2}
                                      dataKey="value"
                                    >
                                      <Cell fill="hsl(var(--chart-1))" />
                                      <Cell fill="hsl(var(--chart-2))" />
                                      <Cell fill="hsl(var(--chart-3))" />
                                    </Pie>
                                    <Tooltip 
                                      content={({ active, payload }) => {
                                        if (active && payload && payload.length) {
                                          return (
                                            <div className="bg-background border rounded-lg p-2 shadow-lg">
                                              <p className="text-sm font-medium">{payload[0].name}</p>
                                              <p className="text-xs text-muted-foreground">{payload[0].payload.percentage}</p>
                                            </div>
                                          );
                                        }
                                        return null;
                                      }}
                                    />
                                    <Legend 
                                      verticalAlign="bottom" 
                                      height={36}
                                      iconType="circle"
                                    />
                                  </PieChart>
                                </ResponsiveContainer>
                              </CardContent>
                            </Card>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Análise de Mercado */}
                    {selectedResearch.research_data.data.marketAnalysis && (
                      <div>
                        <h3 className="font-semibold mb-2">Análise de Mercado</h3>
                        <p className="text-sm whitespace-pre-wrap">{selectedResearch.research_data.data.marketAnalysis}</p>
                      </div>
                    )}

                    {/* Insights */}
                    {selectedResearch.research_data.data.smartInsight && (
                      <div>
                        <h3 className="font-semibold mb-2">Insights Estratégicos</h3>
                        <p className="text-sm whitespace-pre-wrap">{selectedResearch.research_data.data.smartInsight}</p>
                      </div>
                    )}

                    {/* Palavras-chave */}
                    {selectedResearch.research_data.data.marketKeywords && (
                      <div>
                        <h3 className="font-semibold mb-2">Palavras-chave</h3>
                        <div className="flex flex-wrap gap-2">
                          {selectedResearch.research_data.data.marketKeywords.map((keyword: string, idx: number) => (
                            <Badge key={idx} variant="secondary">{keyword}</Badge>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Revenue Leaders */}
                    {selectedResearch.research_data.data.revenueLeaders && selectedResearch.research_data.data.revenueLeaders.length > 0 && (
                      <div>
                        <h3 className="font-semibold mb-2">Produtos Líderes em Faturamento</h3>
                        <div className="space-y-4">
                          {selectedResearch.research_data.data.revenueLeaders.map((group: any, groupIdx: number) => (
                            <div key={groupIdx} className="border rounded-lg p-4">
                              <h4 className="font-medium mb-3">{group.representativeTitle}</h4>
                              <div className="space-y-3">
                                {group.items?.slice(0, 5).map((item: any, itemIdx: number) => (
                                  <div key={itemIdx} className="flex gap-3 p-3 bg-muted rounded-lg">
                                    {item.picture && (
                                      <img 
                                        src={item.picture} 
                                        alt={item.title} 
                                        className="w-16 h-16 object-cover rounded"
                                      />
                                    )}
                                    <div className="flex-1 min-w-0">
                                      <p className="font-medium text-sm truncate">{item.title}</p>
                                      <p className="text-sm text-muted-foreground">R$ {item.price?.toLocaleString('pt-BR')}</p>
                                      <p className="text-xs text-muted-foreground">
                                        Vendas: {item.sales} | Faturamento: R$ {item.revenue?.toLocaleString('pt-BR')}
                                      </p>
                                      {item.link && (
                                        <a 
                                          href={item.link} 
                                          target="_blank" 
                                          rel="noopener noreferrer"
                                          className="text-xs text-primary hover:underline flex items-center gap-1 mt-1"
                                        >
                                          Ver produto
                                          <ExternalLink className="h-3 w-3" />
                                        </a>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Clusters de Preço */}
                    {selectedResearch.research_data.data.clusters && selectedResearch.research_data.data.clusters.length > 0 && (
                      <div>
                        <h3 className="font-semibold mb-2">Segmentação por Preço</h3>
                        <div className="space-y-3">
                          {selectedResearch.research_data.data.clusters.map((cluster: any, idx: number) => (
                            <div key={idx} className="border rounded-lg p-3">
                              <div className="flex items-center justify-between mb-2">
                                <h4 className="font-medium">{cluster.label}</h4>
                                <Badge variant="outline">
                                  R$ {cluster.min} - R$ {cluster.max}
                                </Badge>
                              </div>
                              <p className="text-sm text-muted-foreground">
                                {cluster.items?.length || 0} produtos nesta faixa
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Market Kits */}
                    {selectedResearch.research_data.data.marketKits && selectedResearch.research_data.data.marketKits.length > 0 && (
                      <div>
                        <h3 className="font-semibold mb-2">Kits Identificados</h3>
                        <div className="space-y-3">
                          {selectedResearch.research_data.data.marketKits.slice(0, 5).map((item: any, idx: number) => (
                            <div key={idx} className="flex gap-3 p-3 bg-muted rounded-lg">
                              {item.picture && (
                                <img 
                                  src={item.picture} 
                                  alt={item.title} 
                                  className="w-16 h-16 object-cover rounded"
                                />
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="font-medium text-sm truncate">{item.title}</p>
                                <p className="text-sm text-muted-foreground">R$ {item.price?.toLocaleString('pt-BR')}</p>
                                <p className="text-xs text-muted-foreground">
                                  Vendas: {item.sales}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  );
}