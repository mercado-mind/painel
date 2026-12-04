import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { AuthProvider } from "./hooks/useAuth";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import { Layout } from "./components/Layout";

// Componente de carregamento simples para o Suspense
const PageLoader = () => (
  <div className="flex h-screen w-screen items-center justify-center bg-[#0E2C49]">
    <div className="flex flex-col items-center gap-4">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/20 border-t-white" />
      <span className="text-xs font-bold text-white/40 uppercase tracking-widest">Carregando...</span>
    </div>
  </div>
);

// Páginas Críticas (Carregamento Imediato para SEO/LCP)
import LandingPage from "./pages/LandingPage";
import TestandoAgente from "./pages/TestandoAgente"; // [TESTE] homologação

// Páginas Secundárias (Lazy Loading para performance)
const Index = lazy(() => import("./pages/Index"));
const Login = lazy(() => import("./pages/Login"));
const Admin = lazy(() => import("./pages/Admin"));
const OperationalManagement = lazy(() => import("./pages/OperationalManagement"));
const ComercialSdr = lazy(() => import("./pages/ComercialSdr"));
const Contracts = lazy(() => import("./pages/Contracts"));
const Finance = lazy(() => import("./pages/Finance"));
const Marketing = lazy(() => import("./pages/Marketing"));
const CentralMarketing = lazy(() => import("./pages/CentralMarketing"));
const MarketingMetricas = lazy(() => import("./pages/CentralMarketing").then((m) => ({ default: m.MarketingMetricas })));
const Comercial = lazy(() => import("./pages/Comercial"));
const Publicidade = lazy(() => import("./pages/CentralAgente"));
const ComercialTrafego = lazy(() => import("./pages/ComercialTrafego"));
const Goals = lazy(() => import("./pages/Goals"));
const SettingsCentral = lazy(() => import("./pages/SettingsCentral"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const ClientePricing = lazy(() => import("./pages/ClientePricing"));
const ClienteOverview = lazy(() => import("./pages/ClienteOverview"));
const Log = lazy(() => import("./pages/Log"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const AdminAnnouncements = lazy(() => import("./pages/AdminAnnouncements"));
const AdminLogs = lazy(() => import("./pages/AdminLogs"));
const Obrigado = lazy(() => import("./pages/Obrigado"));
const MlbCallback = lazy(() => import("./pages/MlbCallback"));
const AutorizarML = lazy(() => import("./pages/AutorizarML"));
const Metrics = lazy(() => import("./pages/Metrics"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Alertas = lazy(() => import("./pages/Alertas"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const PlanosAcao = lazy(() => import("./pages/PlanosAcao"));
const PlanEditor = lazy(() => import("./pages/PlanEditor"));
const PlanStructure = lazy(() => import("./pages/PlanStructure"));
const Templates = lazy(() => import("./pages/Templates"));
const TemplateEditor = lazy(() => import("./pages/TemplateEditor"));
const Settings = lazy(() => import("./pages/Settings"));
const Checkout = lazy(() => import("./pages/Checkout"));
const LicenseCheckout = lazy(() => import("./pages/LicenseCheckout"));
const Support = lazy(() => import("./pages/Support"));
const WhiteLabelAdmin = lazy(() => import("./pages/WhiteLabelAdmin"));
const NotFound = lazy(() => import("./pages/NotFound"));
const MarketResearchDetails = lazy(() => import("./components/MarketResearchDetails").then(module => ({ default: module.MarketResearchDetails })));
const Faq = lazy(() => import("./pages/Faq"));
const GenerateIA = lazy(() => import("./pages/GenerateIA"));
const GenerateImagePro = lazy(() => import("./pages/GenerateImagePro"));
const AssetView = lazy(() => import("./pages/AssetView"));
const PromotionsCenter = lazy(() => import("./pages/PromotionsCenter"));
const ClientOnboarding = lazy(() => import("./pages/ClientOnboarding"));
const OnboardingReturn = lazy(() => import("./pages/OnboardingReturn"));
const OperationalControl = lazy(() => import("./pages/OperationalControl"));
const KbLogin = lazy(() => import("./pages/kb/KbLogin"));
const KbHome = lazy(() => import("./pages/kb/KbHome"));
const KbProcess = lazy(() => import("./pages/kb/KbProcess"));
const KbManage = lazy(() => import("./pages/kb/KbManage"));
const KbEditor = lazy(() => import("./pages/kb/KbEditor"));
const KbEtapaEditor = lazy(() => import("./pages/kb/KbEtapaEditor"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Layout>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                {/* Rotas Públicas */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/faq" element={<Faq />} />
                <Route path="/gerate-ia" element={<GenerateIA />} />
                <Route path="/estudio-pro" element={<ProtectedRoute><GenerateImagePro /></ProtectedRoute>} />
                <Route path="/assets/:id" element={<AssetView />} />
                <Route path="/login" element={<Login />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/obrigado" element={<Obrigado />} />
                <Route path="/cadastro-cliente/:token" element={<ClientOnboarding />} />
                <Route path="/cadastro-cliente-retorno" element={<OnboardingReturn />} />
                <Route path="/mlb/callback" element={<MlbCallback />} />

                {/* Base de Conhecimento do operacional: área própria, cada tela confere o acesso (KbShell). */}
                <Route path="/base-de-conhecimento/login" element={<KbLogin />} />
                <Route path="/base-de-conhecimento" element={<KbHome />} />
                <Route path="/base-de-conhecimento/p/:slug" element={<KbProcess />} />
                <Route path="/base-de-conhecimento/gerenciar" element={<KbManage />} />
                <Route path="/base-de-conhecimento/gerenciar/etapas/:id" element={<KbEtapaEditor />} />
                <Route path="/base-de-conhecimento/gerenciar/:id" element={<KbEditor />} />
                
                {/* Rotas de Admin - Protegidas */}
                <Route path="/admin" element={<ProtectedRoute allowedRoles={["admin"]}><Admin /></ProtectedRoute>} />
                <Route path="/admin-dashboard" element={<ProtectedRoute allowedRoles={["admin"]}><AdminDashboard /></ProtectedRoute>} />
                <Route path="/admin-announcements" element={<ProtectedRoute allowedRoles={["admin"]}><AdminAnnouncements /></ProtectedRoute>} />
                <Route path="/admin-logs" element={<ProtectedRoute allowedRoles={["admin"]}><AdminLogs /></ProtectedRoute>} />
                <Route path="/testando-agente" element={<ProtectedRoute allowedRoles={["admin"]}><TestandoAgente /></ProtectedRoute>} />{/* [TESTE] homologação — apagar depois */}
                <Route path="/gestao-operacional/dashboard" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly><OperationalManagement /></ProtectedRoute>} />
                <Route path="/marketing/central/:view" element={<ProtectedRoute section="marketing"><CentralMarketing /></ProtectedRoute>} />
                {/* Reorganização de 24/11: abas que saíram redirecionam para o novo lugar. */}
                <Route path="/marketing/ads" element={<Navigate to="/comercial/trafego" replace />} />
                <Route path="/marketing" element={<Navigate to="/marketing/metricas" replace />} />
                <Route path="/marketing/metricas" element={<ProtectedRoute section="marketing"><MarketingMetricas /></ProtectedRoute>} />
                <Route path="/marketing/overview" element={<Navigate to="/marketing/metricas" replace />} />
                <Route path="/marketing/instagram" element={<Navigate to="/marketing/metricas" replace />} />
                <Route path="/marketing/leads" element={<Navigate to="/comercial/trafego" replace />} />
                <Route path="/comercial/funil" element={<Navigate to="/comercial/visao-geral" replace />} />
                <Route path="/comercial/parados" element={<Navigate to="/comercial/operacao-sdr?aba=visao" replace />} />
                <Route path="/comercial/perdas" element={<Navigate to="/comercial/operacao-sdr?aba=visao" replace />} />
                <Route path="/comercial/origem" element={<Navigate to="/comercial/trafego" replace />} />
                <Route path="/comercial/atividade" element={<Navigate to="/comercial/operacao-sdr?aba=conversas" replace />} />
                <Route path="/marketing/:view" element={<ProtectedRoute section="marketing"><Marketing /></ProtectedRoute>} />
                <Route path="/comercial/trafego" element={<ProtectedRoute section="comercial"><ComercialTrafego /></ProtectedRoute>} />
                <Route path="/comercial/trafego/:view" element={<Navigate to="/comercial/trafego" replace />} />
                <Route path="/comercial/operacao-sdr" element={<ProtectedRoute section="comercial"><ComercialSdr /></ProtectedRoute>} />
                <Route path="/comercial/:view" element={<ProtectedRoute section="comercial"><Comercial /></ProtectedRoute>} />
                <Route path="/comercial" element={<Navigate to="/comercial/visao-geral" replace />} />
                <Route path="/publicidade/agente" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly><Publicidade /></ProtectedRoute>} />
                <Route path="/publicidade/*" element={<Navigate to="/publicidade/agente" replace />} />
                <Route path="/publicidade" element={<Navigate to="/publicidade/agente" replace />} />
                <Route path="/meta/visao-geral" element={<ProtectedRoute goals><Goals /></ProtectedRoute>} />
                <Route path="/meta" element={<Navigate to="/meta/visao-geral" replace />} />
                <Route path="/configuracoes/:view" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly><SettingsCentral /></ProtectedRoute>} />
                <Route path="/configuracoes" element={<Navigate to="/configuracoes/financeiro" replace />} />
                <Route path="/financeiro/configuracoes" element={<Navigate to="/configuracoes/financeiro" replace />} />
                <Route path="/financeiro/:view" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly><Finance /></ProtectedRoute>} />
                <Route path="/juridico/:view" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly><Contracts /></ProtectedRoute>} />
                <Route path="/gestao-operacional/financeiro" element={<Navigate to="/financeiro/dre" replace />} />
                <Route path="/gestao-operacional/contratos" element={<Navigate to="/juridico/contratos" replace />} />
                <Route path="/gestao-operacional/saude-base" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly><OperationalManagement /></ProtectedRoute>} />
                <Route path="/gestao-operacional/consultar-anuncio" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly><OperationalManagement /></ProtectedRoute>} />
                <Route path="/gestao-operacional/aprovar-tarefas" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly><OperationalManagement /></ProtectedRoute>} />
                <Route path="/gestao-operacional/configuracoes" element={<ProtectedRoute allowedRoles={["admin"]} adminOnly><OperationalManagement /></ProtectedRoute>} />
                <Route path="/white-label" element={<ProtectedRoute allowedRoles={["admin", "aluno_white_label"]}><WhiteLabelAdmin /></ProtectedRoute>} />
                <Route path="/white-label/:tab" element={<ProtectedRoute allowedRoles={["admin", "aluno_white_label"]}><WhiteLabelAdmin /></ProtectedRoute>} />

                {/* Rotas de Cliente - Protegidas */}
                <Route path="/anuncios" element={<ProtectedRoute><Index /></ProtectedRoute>} />
                <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                <Route path="/metrics" element={<ProtectedRoute><Metrics /></ProtectedRoute>} />
                <Route path="/alertas" element={<ProtectedRoute><Alertas /></ProtectedRoute>} />
                <Route path="/pricing" element={<ProtectedRoute><ClientePricing /></ProtectedRoute>} />
                <Route path="/overview" element={<ProtectedRoute><ClienteOverview /></ProtectedRoute>} />
                <Route path="/log" element={<ProtectedRoute><Log /></ProtectedRoute>} />
                <Route path="/autorizar-ml" element={<ProtectedRoute><AutorizarML /></ProtectedRoute>} />
                <Route path="/planos" element={<ProtectedRoute><PlanosAcao /></ProtectedRoute>} />
                <Route path="/planos/config" element={<ProtectedRoute><PlanStructure /></ProtectedRoute>} />
                <Route path="/planos/templates" element={<ProtectedRoute><Templates /></ProtectedRoute>} />
                <Route path="/planos/templates/novo" element={<ProtectedRoute><TemplateEditor /></ProtectedRoute>} />
                <Route path="/planos/templates/:id" element={<ProtectedRoute><TemplateEditor /></ProtectedRoute>} />
                <Route path="/planos/:id" element={<ProtectedRoute><PlanEditor /></ProtectedRoute>} />
                <Route path="/pesquisa-mercado/:id" element={<ProtectedRoute><MarketResearchDetails /></ProtectedRoute>} />
                <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
                <Route path="/support" element={<ProtectedRoute><Support /></ProtectedRoute>} />
                <Route path="/central-promocoes" element={<ProtectedRoute allowedRoles={["funcionario"]}><PromotionsCenter /></ProtectedRoute>} />
                <Route path="/controle-operacional/tarefas-internas" element={<ProtectedRoute allowedRoles={["funcionario"]}><OperationalControl /></ProtectedRoute>} />
                <Route path="/controle-operacional/analise-cliente" element={<ProtectedRoute allowedRoles={["funcionario"]}><OperationalControl /></ProtectedRoute>} />
                <Route path="/controle-operacional/metricas-cliente" element={<ProtectedRoute allowedRoles={["funcionario"]}><OperationalControl /></ProtectedRoute>} />
                <Route path="/controle-operacional/evolucao-cliente" element={<ProtectedRoute allowedRoles={["funcionario"]}><OperationalControl /></ProtectedRoute>} />
                <Route path="/controle-operacional/metas-cliente" element={<ProtectedRoute allowedRoles={["funcionario"]}><OperationalControl /></ProtectedRoute>} />
                <Route path="/controle-operacional/configuracoes" element={<ProtectedRoute allowedRoles={["funcionario"]}><OperationalControl /></ProtectedRoute>} />
                <Route path="/checkout" element={<ProtectedRoute><Checkout /></ProtectedRoute>} />
                <Route path="/checkout-licenca" element={<ProtectedRoute allowedRoles={["admin", "aluno_white_label"]}><LicenseCheckout /></ProtectedRoute>} />

                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </Layout>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
