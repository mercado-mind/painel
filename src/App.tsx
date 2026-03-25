import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { AuthProvider } from "./hooks/useAuth";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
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
              <Route path="/" element={<Index />} />
              <Route path="/login" element={<Login />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="/admin-dashboard" element={<AdminDashboard />} />
              <Route path="/admin-announcements" element={<AdminAnnouncements />} />
              <Route path="/admin-logs" element={<AdminLogs />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/metrics" element={<Metrics />} />
              <Route path="/alertas" element={<Alertas />} />
              <Route path="/pricing" element={<ClientePricing />} />
              <Route path="/overview" element={<ClienteOverview />} />
              <Route path="/log" element={<Log />} />
              <Route path="/autorizar-ml" element={<AutorizarML />} />
              <Route path="/white-label" element={<WhiteLabelAdmin />} /> 
              <Route path="/white-label/:tab" element={<WhiteLabelAdmin />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/obrigado" element={<Obrigado />} />
              <Route path="/mlb/callback" element={<MlbCallback />} />
              <Route path="/planos" element={<PlanosAcao />} />
              <Route path="/planos/config" element={<PlanStructure />} />
              <Route path="/planos/templates" element={<Templates />} />
              <Route path="/planos/templates/novo" element={<TemplateEditor />} />
              <Route path="/planos/templates/:id" element={<TemplateEditor />} />
              <Route path="/planos/:id" element={<PlanEditor />} />
              <Route path="/pesquisa-mercado/:id" element={<MarketResearchDetails />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/support" element={<Support />} />
              <Route path="/checkout" element={<Checkout />} />
              <Route path="/checkout-licenca" element={<LicenseCheckout />} />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Layout>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
