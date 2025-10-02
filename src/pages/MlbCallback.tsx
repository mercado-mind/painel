import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

export default function MlbCallback() {
  const navigate = useNavigate();

  useEffect(() => {
    // Esta página é apenas um placeholder
    // O callback real é tratado pelo edge function ml-oauth-callback
    // que redireciona para /obrigado
    const timer = setTimeout(() => {
      navigate("/obrigado");
    }, 1000);

    return () => clearTimeout(timer);
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted p-4">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
        <p className="text-lg">Processando autorização...</p>
      </div>
    </div>
  );
}
