import { Lock, Sparkles, Zap, Shield, BarChart3, Bot } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface UpgradeModalProps {
    open: boolean;
    onClose: () => void;
    feature?: string; // Nome da feature bloqueada, para personalizar a mensagem
}

const benefits = [
    { icon: Bot, text: "Alertas inteligentes do Robô" },
    { icon: Shield, text: "Diagnóstico completo de qualidade" },
    { icon: BarChart3, text: "Detalhes de score por anúncio" },
    { icon: Zap, text: "Recomendações de melhorias" },
];

export function UpgradeModal({ open, onClose, feature }: UpgradeModalProps) {
    return (
        <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader className="text-center items-center">
                    <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center mb-3 shadow-lg">
                        <Sparkles className="h-8 w-8 text-white" />
                    </div>
                    <DialogTitle className="text-xl font-black text-slate-900">
                        Desbloqueie o Mercado Mind Pro
                    </DialogTitle>
                    <DialogDescription className="text-sm text-slate-500 mt-1">
                        {feature
                            ? `Para acessar "${feature}", faça upgrade para o plano Pro.`
                            : "Tenha acesso completo a todas as ferramentas do painel."
                        }
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 my-4">
                    {benefits.map((b, i) => (
                        <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                            <div className="h-9 w-9 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
                                <b.icon className="h-4.5 w-4.5 text-blue-600" />
                            </div>
                            <span className="text-sm font-medium text-slate-700">{b.text}</span>
                        </div>
                    ))}
                </div>

                <Button
                    className="w-full h-12 text-base font-bold bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-lg"
                    onClick={() => {
                        // TODO: Redirecionar para página de checkout/Asaas
                        window.open("https://mercadomind.com.br", "_blank");
                    }}
                >
                    <Zap className="h-5 w-5 mr-2" />
                    Fazer Upgrade Agora
                </Button>

                <p className="text-[11px] text-center text-slate-400 mt-1">
                    Cancele a qualquer momento. Sem compromisso.
                </p>
            </DialogContent>
        </Dialog>
    );
}

// Componente de overlay de blur para usar nos cards bloqueados
interface UpgradeOverlayProps {
    message?: string;
    count?: number; // Quantidade de alertas encontrados (para gerar FOMO)
    onClick: () => void;
}

export function UpgradeOverlay({ message, count, onClick }: UpgradeOverlayProps) {
    return (
        <div
            className="absolute inset-0 z-10 flex flex-col items-center justify-center cursor-pointer rounded-xl"
            onClick={onClick}
            style={{ backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}
        >
            <div className="bg-white/90 backdrop-blur-sm rounded-2xl px-6 py-4 shadow-xl border border-slate-200 text-center max-w-[240px]">
                <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center mx-auto mb-2">
                    <Lock className="h-5 w-5 text-white" />
                </div>
                {count !== undefined && count > 0 && (
                    <p className="text-xs font-bold text-orange-600 mb-1">
                        {count} {count === 1 ? "alerta encontrado" : "alertas encontrados"}
                    </p>
                )}
                <p className="text-xs font-medium text-slate-600 mb-3">
                    {message || "Disponível no plano Pro"}
                </p>
                <div className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-bold shadow-md hover:shadow-lg transition-shadow">
                    <Zap className="h-3.5 w-3.5" />
                    Fazer Upgrade
                </div>
            </div>
        </div>
    );
}
