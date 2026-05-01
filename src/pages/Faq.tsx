import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, ChevronRight, Settings, UserCircle, Briefcase, Users, AlertTriangle } from "lucide-react";
import { faqData } from "@/data/FaqData";

const iconMap: Record<string, React.ReactNode> = {
  Settings: <Settings className="h-6 w-6" />,
  UserCircle: <UserCircle className="h-6 w-6" />,
  Briefcase: <Briefcase className="h-6 w-6" />,
  Users: <Users className="h-6 w-6" />,
  AlertTriangle: <AlertTriangle className="h-6 w-6" />,
};

const Faq = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Restaura o topo da página ao trocar de categoria
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [activeCategory, searchQuery]);

  const searchResults = faqData.flatMap((category) => {
    return category.items
      .filter((item) =>
        item.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (typeof item.answer === 'string' && item.answer.toLowerCase().includes(searchQuery.toLowerCase()))
      )
      .map(item => ({ ...item, categoryTitle: category.title }));
  });

  const currentCategoryData = faqData.find((c) => c.id === activeCategory);

  return (
    <div className="min-h-screen bg-[#F8FAFC] font-sans selection:bg-[#0E2C49] selection:text-white">
      {/* 1. Header (Fixo, Branco, com Busca Geral Centralizada) */}
      <nav className="fixed top-0 w-full z-50 bg-white border-b border-slate-200 h-16 flex items-center shadow-sm">
        <div className="container mx-auto px-4 lg:px-6 flex items-center justify-between gap-4 lg:gap-8">
          
          {/* Logo e Breadcrumb */}
          <div className="flex items-center shrink-0">
            <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate("/")}>
              <img src="/favicon.png" alt="M" className="h-8 w-8 object-contain" />
              <span className="text-xl font-black tracking-tighter text-slate-800 hidden md:block leading-none">
                MERCADO<span className="text-[#0E2C49]"> MIND</span>
              </span>
            </div>
            <div className="hidden lg:flex items-center gap-2 ml-4 px-3 border-l border-slate-200 cursor-pointer" onClick={() => { setActiveCategory(null); setSearchQuery(""); navigate("/faq"); }}>
              <span className="text-sm font-bold text-slate-600 hover:text-[#0E2C49] transition-colors">Central de Ajuda</span>
            </div>
          </div>

          {/* Barra de Pesquisa Integrada no Header (Estilo ML) */}
          <div className="flex-1 max-w-2xl relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por termo, dúvida ou funcionalidade..." 
              className="w-full pl-10 h-10 rounded-full bg-slate-50 border-slate-200 focus-visible:ring-2 focus-visible:ring-[#0E2C49]/20 text-sm font-medium transition-all"
            />
          </div>

          {/* Ações (Auth) */}
          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <Button onClick={() => navigate("/anuncios")} className="rounded-full bg-slate-900 hover:bg-slate-800 text-white font-bold h-9 shadow-sm hidden sm:flex">
                Ir para o Painel
              </Button>
            ) : (
              <>
                <Link to="/login" className="hidden lg:block text-sm font-bold text-slate-600 hover:text-[#0E2C49] transition-colors px-4">Entrar</Link>
                <Button onClick={() => navigate("/login")} className="rounded-full bg-[#0E2C49] hover:bg-[#0E2C49] text-white font-bold h-9 shadow-sm">
                  Começar Agora
                </Button>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* 2. Banner Block (Azul Sólido Estilo API Docs / Mercado Livre) */}
      <div className="bg-[#0E2C49] pt-28 pb-32 text-white relative flex items-center justify-center overflow-hidden">
        {/* Curvas Radiais no Fundo */}
        <div className="absolute top-0 right-0 w-[600px] h-[600px] bg-blue-500/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="absolute -bottom-20 -left-20 w-[400px] h-[400px] bg-indigo-500/10 rounded-full blur-[100px] pointer-events-none" />
        
        <div className="container mx-auto px-4 lg:px-6 relative z-10">
          
          {/* Título e Texto baseados no Estado (Busca, Categoria, ou Home) */}
          {searchQuery ? (
            <div className="max-w-4xl space-y-2">
              <div className="flex items-center gap-2 text-blue-200 text-sm font-bold mb-4">
                <span className="cursor-pointer hover:text-white" onClick={() => { setSearchQuery(""); setActiveCategory(null); }}>Central de Ajuda</span>
                <ChevronRight className="h-4 w-4 opacity-50" />
                <span>Resultados da sua Busca</span>
              </div>
              <h1 className="text-4xl md:text-5xl font-bold tracking-tight">Resultados da busca</h1>
              <p className="text-lg text-blue-100 font-medium">Buscando documentos relacionados a: <span className="text-white font-bold">"{searchQuery}"</span></p>
            </div>
          ) : activeCategory && currentCategoryData ? (
            <div className="max-w-4xl space-y-2">
              <div className="flex items-center gap-2 text-blue-200 text-sm font-bold mb-4">
                <span className="cursor-pointer hover:text-white transition-colors" onClick={() => setActiveCategory(null)}>Central de Ajuda</span>
                <ChevronRight className="h-4 w-4 opacity-50" />
                <span className="text-white">{currentCategoryData.title}</span>
              </div>
              <h1 className="text-4xl md:text-5xl font-bold tracking-tight">{currentCategoryData.title}</h1>
              <p className="text-lg text-blue-100 font-medium">Confira todas as informações necessárias sobre {currentCategoryData.title.toLowerCase()}.</p>
            </div>
          ) : (
            <div className="max-w-4xl space-y-3">
              <h1 className="text-4xl md:text-5xl font-bold tracking-tight">Como podemos te ajudar?</h1>
              <p className="text-lg text-blue-100 font-medium">Selecione uma categoria para consultar as informações disponíveis e dominar sua operação.</p>
            </div>
          )}
        </div>
      </div>

      {/* 3. Área de Conteúdo (Sobe em cima do Banner) */}
      <main className="container mx-auto px-4 lg:px-6 -mt-20 pb-24 relative z-20">
        
        {/* === ESTADO: BUSCANDO === */}
        {searchQuery ? (
          <div className="bg-white rounded-t-xl rounded-b-xl md:rounded-tl-none border-t border-slate-200/50 shadow-xl overflow-hidden min-h-[50vh]">
            {searchResults.length > 0 ? (
              <div className="p-6 md:p-12 max-w-4xl">
                <h3 className="text-xl font-bold text-slate-800 mb-6">Encontramos os seguintes artigos:</h3>
                <Accordion type="single" collapsible className="w-full space-y-4">
                  {searchResults.map((item, idx) => (
                    <AccordionItem 
                      key={idx} 
                      value={`search-${idx}`} 
                      className="border-none rounded-2xl bg-slate-50 group hover:shadow-md transition-all px-4"
                    >
                      <AccordionTrigger className="hover:no-underline py-5 text-left">
                        <div className="flex flex-col gap-1 items-start">
                          <span className="text-[10px] font-black text-blue-500 uppercase tracking-widest bg-blue-50 px-2 py-0.5 rounded-sm">{item.categoryTitle}</span>
                          <span className="text-[17px] font-bold text-slate-800 hover:text-[#0E2C49] leading-tight">
                            {item.question}
                          </span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-6">
                        <div className="text-base text-slate-600 font-medium leading-relaxed bg-white p-5 rounded-xl shadow-sm border border-slate-100 whitespace-pre-wrap">
                          {item.answer}
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            ) : (
              <div className="py-32 text-center flex flex-col items-center justify-center">
                <Search className="h-16 w-16 text-slate-200 mb-6" />
                <h3 className="text-2xl font-bold text-slate-800 mb-2">Nenhum resultado</h3>
                <p className="text-slate-500 font-medium text-lg">
                  Não localizamos nenhuma resposta exata para "{searchQuery}".
                </p>
                <Button variant="outline" className="mt-8 font-bold rounded-full px-8" onClick={() => setSearchQuery("")}>Limpar Busca</Button>
              </div>
            )}
          </div>

        // === ESTADO: TELA INICIAL (GRID DE CARDS EXATAMENTE COMO ML) ===
        ) : !searchQuery && !activeCategory ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-in fade-in slide-in-from-bottom-8">
            {faqData.map((category) => (
              <div 
                key={category.id}
                onClick={() => setActiveCategory(category.id)}
                className="group bg-white rounded-2xl p-8 hover:shadow-2xl shadow-lg border border-slate-100 cursor-pointer transition-all duration-300 transform hover:-translate-y-2 flex flex-col min-h-[220px] overflow-hidden relative"
              >
                {/* Efeito de Coruja / Splash Colorido Padrão ML */}
                <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full bg-[#0E2C49] opacity-5 group-hover:scale-[2.5] transition-transform duration-700 pointer-events-none" />
                <div className="absolute top-4 right-4 h-6 w-6 rounded-full bg-[#0E2C49]/10 group-hover:bg-[#0E2C49]/20 pointer-events-none transition-colors duration-300" />
                
                <div className="flex-1 relative z-10 flex flex-col items-center justify-center text-center">
                  <div className="h-12 w-12 text-[#0E2C49] group-hover:scale-110 transition-transform duration-300 mb-6">
                    {iconMap[category.iconName]}
                  </div>
                  <h3 className="text-2xl font-black text-slate-800 mb-2 leading-tight px-2">{category.title}</h3>
                </div>
              </div>
            ))}
          </div>

        // === ESTADO: DETALHES DA CATEGORIA (SPLIT ESQUEDA/DIREITA) ===
        ) : activeCategory && currentCategoryData ? (
          <div className="flex flex-col lg:flex-row shadow-2xl rounded-tr-xl rounded-b-xl overflow-hidden bg-slate-50 animate-in fade-in slide-in-from-bottom-4 border border-slate-200">
            
            {/* Esquerda: Menu Lateral Limpo */}
            <div className="w-full lg:w-72 bg-white lg:border-r border-slate-200 shrink-0">
              <div className="p-8">
                <h4 className="text-[13px] font-black uppercase text-slate-800 tracking-wider mb-6 pb-4 border-b border-slate-100">
                  Documentação
                </h4>
                
                {/* Desktop: Lista Vertical */}
                <div className="hidden lg:flex flex-col gap-1">
                  {faqData.map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => setActiveCategory(cat.id)}
                      className={`text-left px-4 py-3 rounded-lg text-[15px] transition-all flex items-center justify-between ${
                        activeCategory === cat.id 
                        ? "bg-blue-50 text-[#0E2C49] font-black border-l-4 border-[#0E2C49]" 
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 border-l-4 border-transparent font-medium"
                      }`}
                    >
                      <span className="leading-tight">{cat.title}</span>
                      {activeCategory === cat.id && <ChevronRight className="h-4 w-4 shrink-0 opacity-50 ml-2" />}
                    </button>
                  ))}
                </div>

                {/* Mobile: Scroll Horizontal Rapido */}
                <div className="lg:hidden flex gap-3 overflow-x-auto pb-4 scrollbar-hide -mx-2 px-2">
                  {faqData.map((cat) => (
                     <button
                     key={cat.id}
                     onClick={() => setActiveCategory(cat.id)}
                     className={`shrink-0 px-5 py-2.5 rounded-full text-sm font-bold transition-all whitespace-nowrap ${
                       activeCategory === cat.id 
                       ? "bg-[#0E2C49] text-white shadow-md shadow-[#1a5c99]/30" 
                       : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                     }`}
                   >
                     {cat.title}
                   </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Direita: Conteúdo Branco Limpo com Accordion */}
            <div className="flex-1 bg-white p-6 md:p-12 lg:p-16 min-w-0">
              <div className="max-w-3xl">
                <div className="flex items-center justify-between gap-4 mb-10 border-b border-slate-100 pb-8">
                  <div>
                    <span className="text-sm font-bold text-slate-500 mb-2 block">Conteúdos</span>
                    <h2 className="text-3xl font-black text-slate-900 tracking-tight leading-none mb-3">
                      {currentCategoryData.title}
                    </h2>
                    <p className="text-lg text-slate-500 font-medium">
                      {currentCategoryData.description}
                    </p>
                  </div>
                  <div className="hidden sm:flex h-16 w-16 bg-[#F8FAFC] text-[#0E2C49] rounded-[1.5rem] items-center justify-center shrink-0 shadow-inner">
                    {iconMap[currentCategoryData.iconName]}
                  </div>
                </div>

                <div className="space-y-2">
                  <Accordion type="single" collapsible className="w-full">
                    {currentCategoryData.items.map((item, idx) => (
                      <AccordionItem 
                        key={idx} 
                        value={`cat-item-${idx}`} 
                        className="border-b border-slate-100 group"
                      >
                        <AccordionTrigger className="hover:no-underline py-6 text-left group-hover:text-[#0E2C49]">
                          <span className="text-[17px] font-bold text-slate-800 leading-tight pr-4 transition-colors">
                            {item.question}
                          </span>
                        </AccordionTrigger>
                        <AccordionContent className="pb-8">
                          <div className="text-base text-slate-600 font-medium leading-relaxed whitespace-pre-wrap pl-2 border-l-2 border-slate-200">
                            {item.answer}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                </div>
              </div>
            </div>
            
          </div>
        ) : null}

      </main>
    </div>
  );
};

export default Faq;
