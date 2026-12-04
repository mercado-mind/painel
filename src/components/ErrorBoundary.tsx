import React, { Component, ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "./ui/button";
import { isChunkLoadError, reloadOnceForNewVersion } from "@/lib/chunkReload";

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  errorStr: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorStr: ""
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorStr: error.message };
  }

  public componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
    // Versão nova publicada com a aba aberta: recarrega a mesma tela uma vez, sem mostrar erro.
    if (isChunkLoadError(error)) reloadOnceForNewVersion();
  }

  private handleReset = () => {
    // Preservar apenas Auth e limpar o restante do cache
    try {
      const session = localStorage.getItem("mm_session");
      const profile = localStorage.getItem("mm_profile");

      localStorage.clear();
      sessionStorage.clear();

      if (session) localStorage.setItem("mm_session", session);
      if (profile) localStorage.setItem("mm_profile", profile);
    } catch (e) {
      console.warn("Could not clear cache", e);
    }

    // Recarrega a mesma tela (antes voltava para o início e a pessoa perdia onde estava)
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
          <div className="bg-red-50 p-6 md:p-8 rounded-3xl border border-red-100 max-w-md w-full shadow-[0_8px_30px_rgb(0,0,0,0.04)] flex flex-col items-center">
            <div className="h-20 w-20 bg-white rounded-full flex items-center justify-center mb-6 shadow-sm border border-red-100">
              <AlertCircle className="h-10 w-10 text-red-500" />
            </div>

            <h2 className="text-2xl font-black text-slate-800 mb-2">Ops! Tela travou</h2>
            <p className="text-slate-600 font-medium text-sm mb-6 leading-relaxed">
              Isso costuma acontecer quando lançamos uma atualização e o seu navegador tenta usar dados incompatíveis guardados na memória.
            </p>

            <div className="bg-white p-3 rounded-xl border border-red-50 text-xs text-left w-full overflow-hidden text-slate-400 mb-6 font-mono truncate">
              {this.state.errorStr || "React runtime crash."}
            </div>

            <Button
              onClick={this.handleReset}
              className="w-full h-12 text-[15px] font-bold bg-primary hover:bg-primary-dark text-white shadow-xl shadow-primary/20"
            >
              <RefreshCw className="mr-2 h-5 w-5" />
              Recarregar Painel
            </Button>
            <p className="mt-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest">Seu login não será perdido</p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
