import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ArrowLeft, Mail, Loader2, CheckCircle2 } from "lucide-react";

export default function ForgotPassword() {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [emailSent, setEmailSent] = useState(false);
    const navigate = useNavigate();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!email) {
            toast.error("Por favor, digite seu email");
            return;
        }

        setLoading(true);

        try {
            const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";

            const response = await fetch(`${apiUrl}/api/auth/forgot-password`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ email })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Erro ao solicitar reset de senha");
            }

            setEmailSent(true);
            toast.success("Email de recuperação enviado! Verifique sua caixa de entrada.");
        } catch (error: unknown) {
            const errorMessage = error instanceof Error ? error.message : "Erro ao solicitar reset de senha";
            toast.error(errorMessage);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen w-full flex items-center justify-center bg-[#F8FAFC] relative overflow-hidden font-sans">
            {/* Background decoration */}
            <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-500/5 rounded-full blur-[120px] pointer-events-none" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-indigo-500/5 rounded-full blur-[120px] pointer-events-none" />

            <div className="w-full max-w-[400px] px-6 relative z-10 animate-in fade-in zoom-in duration-500 py-8">
                <div className="flex flex-col items-center mb-6">
                    <div className="h-14 w-14 p-3 bg-white rounded-2xl shadow-xl shadow-blue-500/10 mb-4 flex items-center justify-center border border-white/50 cursor-pointer" onClick={() => navigate('/login')}>
                        <img src="/favicon.png" alt="Mercado Mind Logo" className="w-full h-full object-contain" />
                    </div>
                    <h1 className="text-2xl font-black tracking-tight text-[#124675]">
                        Mercado <span className="text-blue-500">Mind</span>
                    </h1>
                </div>

                <div className="bg-white/80 backdrop-blur-xl border border-white p-6 rounded-[1.5rem] shadow-2xl shadow-blue-900/5">
                    {emailSent ? (
                        <div className="text-center py-4">
                            <div className="mx-auto mb-6 w-20 h-20 bg-green-50 rounded-3xl flex items-center justify-center border border-green-100 animate-bounce">
                                <CheckCircle2 className="h-10 w-10 text-green-500" />
                            </div>
                            <h2 className="text-2xl font-bold text-slate-900">Email Enviado!</h2>
                            <p className="text-slate-500 mt-3 text-sm leading-relaxed px-4">
                                Enviamos as instruções de recuperação para <br />
                                <strong className="text-slate-800">{email}</strong>
                            </p>

                            <div className="mt-8 pt-8 border-t border-slate-100">
                                <Button
                                    variant="outline"
                                    className="w-full h-12 border-slate-200 rounded-xl font-bold text-slate-600 hover:bg-slate-50 transition-all"
                                    onClick={() => navigate("/login")}
                                >
                                    <ArrowLeft className="mr-2 h-4 w-4" />
                                    Voltar para o Login
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="mb-8">
                                <h2 className="text-xl font-bold text-slate-900">Recuperar Senha</h2>
                                <p className="text-sm text-slate-500 mt-1">Insira seu e-mail para receber um link de reset</p>
                            </div>

                            <form onSubmit={handleSubmit} className="space-y-6">
                                <div className="space-y-2">
                                    <label htmlFor="email" className="text-xs font-bold uppercase tracking-wider text-slate-400 ml-1">
                                        E-mail cadastrado
                                    </label>
                                    <div className="relative group">
                                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors">
                                            <Mail className="h-5 w-5" />
                                        </div>
                                        <Input
                                            id="email"
                                            type="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            placeholder="seu@email.com"
                                            className="pl-12 h-11 bg-slate-50/50 border-slate-200 rounded-xl focus:ring-blue-500 focus:border-blue-500 transition-all text-slate-900 placeholder:text-slate-400"
                                            required
                                            disabled={loading}
                                            autoFocus
                                        />
                                    </div>
                                </div>

                                <div className="space-y-4 pt-2">
                                    <Button
                                        type="submit"
                                        disabled={loading}
                                        className="w-full h-11 bg-[#124675] hover:bg-[#0d3458] text-white rounded-xl font-bold text-sm shadow-lg shadow-blue-900/20 transition-all active:scale-[0.98]"
                                    >
                                        {loading ? (
                                            <div className="flex items-center gap-2">
                                                <Loader2 className="h-5 w-5 animate-spin" />
                                                <span>Enviando link...</span>
                                            </div>
                                        ) : (
                                            "Enviar Instruções"
                                        )}
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="ghost"
                                        className="w-full h-12 text-slate-500 hover:text-[#124675] hover:bg-transparent font-bold text-sm"
                                        onClick={() => navigate("/login")}
                                        disabled={loading}
                                    >
                                        <ArrowLeft className="mr-2 h-4 w-4" />
                                        Cancelar e Voltar
                                    </Button>
                                </div>
                            </form>
                        </>
                    )}
                </div>

                <div className="mt-8 text-center text-slate-400 text-[10px] font-medium">
                    &copy; {new Date().getFullYear()} Mercado Mind. Todos os direitos reservados.
                </div>
            </div>
        </div>
    );
}
