import { FormEvent, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Store } from "lucide-react";
import { useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const API_BASE_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "" : "http://localhost:3000");

interface FormInfo {
  plan_label: string;
  contract_label: string;
  expires_at: string;
}

interface Credentials {
  email: string;
  password: string;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Erro inesperado";
}

export default function ClientOnboarding() {
  const { token = "" } = useParams();
  const [formInfo, setFormInfo] = useState<FormInfo | null>(null);
  const [loadingForm, setLoadingForm] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [loginUrl, setLoginUrl] = useState("/login");

  useEffect(() => {
    const controller = new AbortController();
    const loadForm = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/client-onboarding/forms/${encodeURIComponent(token)}`, {
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Link de cadastro inválido");
        setFormInfo(data);
      } catch (requestError: unknown) {
        if (!(requestError instanceof DOMException && requestError.name === "AbortError")) {
          setError(errorMessage(requestError));
        }
      } finally {
        setLoadingForm(false);
      }
    };
    loadForm();
    return () => controller.abort();
  }, [token]);

  const submitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const formData = new FormData(event.currentTarget);
      const response = await fetch(
        `${API_BASE_URL}/api/client-onboarding/forms/${encodeURIComponent(token)}/submit`,
        { method: "POST", body: formData }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Não foi possível concluir o cadastro");
      setCredentials(data.credentials);
      setLoginUrl(data.login_url || "/login");
    } catch (requestError: unknown) {
      setError(errorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingForm) {
    return <div className="flex min-h-[70vh] items-center justify-center"><Loader2 className="h-10 w-10 animate-spin" /></div>;
  }

  if (!formInfo) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg items-center px-4">
        <Card className="w-full"><CardHeader><CardTitle>Link indisponível</CardTitle><CardDescription>{error}</CardDescription></CardHeader></Card>
      </div>
    );
  }

  if (credentials) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-xl items-center px-4 py-10">
        <Card className="w-full border-emerald-200">
          <CardHeader className="text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <CardTitle>Cadastro concluído!</CardTitle>
            <CardDescription>Guarde seus dados de acesso ao Painel Mercado Mind.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">E-mail</p>
              <p className="break-all font-mono font-semibold">{credentials.email}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Senha</p>
              <p className="break-all font-mono font-semibold">{credentials.password}</p>
            </div>
            <Button className="w-full" onClick={() => window.location.assign(loginUrl)}>Acessar o painel</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3"><Store className="h-8 w-8 text-primary" /><div><CardTitle>Cadastro de cliente</CardTitle><CardDescription>Plano contratado: {formInfo.plan_label} · {formInfo.contract_label}</CardDescription></div></div>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitForm} className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="store_name">Nome da loja *</Label><Input id="store_name" name="store_name" required disabled={submitting} /></div>
            <div className="space-y-2"><Label htmlFor="responsible_name">Nome do responsável *</Label><Input id="responsible_name" name="responsible_name" required disabled={submitting} /></div>
            <div className="space-y-2"><Label htmlFor="responsible_phone">Telefone do responsável *</Label><Input id="responsible_phone" name="responsible_phone" type="tel" required disabled={submitting} /></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="store_niche">Nicho da loja *</Label><Input id="store_niche" name="store_niche" required disabled={submitting} /></div>
            <div className="space-y-2"><Label htmlFor="tax_rate">Alíquota de imposto (%) *</Label><Input id="tax_rate" name="tax_rate" type="number" min="0" max="100" step="0.01" required disabled={submitting} /></div>
            <div className="space-y-2"><Label htmlFor="logo">Logo da empresa *</Label><Input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" required disabled={submitting} /></div>
            <div className="space-y-2"><Label htmlFor="market_research_quantity">Quantidade de pesquisas *</Label><Input id="market_research_quantity" name="market_research_quantity" type="number" min="0" step="1" required disabled={submitting} /></div>
            <div className="space-y-2"><Label htmlFor="advertising_quantity">Quantidade de anúncios *</Label><Input id="advertising_quantity" name="advertising_quantity" type="number" min="0" step="1" required disabled={submitting} /></div>
            {error ? <p role="alert" className="sm:col-span-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
            <Button type="submit" className="sm:col-span-2" disabled={submitting}>
              {submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Criando seu acesso...</> : "Concluir cadastro"}
            </Button>
            <p className="sm:col-span-2 text-center text-xs text-muted-foreground">Este formulário expira em {new Date(formInfo.expires_at).toLocaleString("pt-BR")}.</p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
