import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { AuthProvider } from "./hooks/useAuth";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import Index from "./pages/Index";
import Login from "./pages/Login";
import Admin from "./pages/Admin";
import Dashboard from "./pages/Dashboard";
import ClientePricing from "./pages/ClientePricing";
import ClienteOverview from "./pages/ClienteOverview";
import Log from "./pages/Log";
import AdminDashboard from "./pages/AdminDashboard";
import AdminAnnouncements from "./pages/AdminAnnouncements";
import AdminLogs from "./pages/AdminLogs";
import Obrigado from "./pages/Obrigado";
import MlbCallback from "./pages/MlbCallback";
import AutorizarML from "./pages/AutorizarML";
import Metrics from "./pages/Metrics";
import ResetPassword from "./pages/ResetPassword";
import Alertas from "./pages/Alertas";
import ForgotPassword from "./pages/ForgotPassword";
import PlanosAcao from "./pages/PlanosAcao";
import PlanEditor from "./pages/PlanEditor";
import PlanStructure from "./pages/PlanStructure";
import Templates from "./pages/Templates";
import TemplateEditor from "./pages/TemplateEditor";
import Settings from "./pages/Settings";
import Checkout from "./pages/Checkout";
import LicenseCheckout from "./pages/LicenseCheckout";
import Support from "./pages/Support";
import WhiteLabelAdmin from "./pages/WhiteLabelAdmin";
import NotFound from "./pages/NotFound";
import { MarketResearchDetails } from "./components/MarketResearchDetails";
import { Layout } from "./components/Layout";
import LandingPage from "./pages/LandingPage";
import Faq from "./pages/Faq";
import GenerateIA from "./pages/GenerateIA";
import GenerateImagePro from "./pages/GenerateImagePro";
import AssetView from "./pages/AssetView";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Layout>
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
              <Route path="/mlb/callback" element={<MlbCallback />} />
              
              {/* Rotas de Admin - Protegidas */}
              <Route path="/admin" element={<ProtectedRoute allowedRoles={["admin"]}><Admin /></ProtectedRoute>} />
              <Route path="/admin-dashboard" element={<ProtectedRoute allowedRoles={["admin"]}><AdminDashboard /></ProtectedRoute>} />
              <Route path="/admin-announcements" element={<ProtectedRoute allowedRoles={["admin"]}><AdminAnnouncements /></ProtectedRoute>} />
              <Route path="/admin-logs" element={<ProtectedRoute allowedRoles={["admin"]}><AdminLogs /></ProtectedRoute>} />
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
              <Route path="/checkout" element={<ProtectedRoute><Checkout /></ProtectedRoute>} />
              <Route path="/checkout-licenca" element={<ProtectedRoute allowedRoles={["admin", "aluno_white_label"]}><LicenseCheckout /></ProtectedRoute>} />

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Layout>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
