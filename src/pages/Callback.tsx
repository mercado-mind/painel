import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";

const Callback = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState("Processing authentication...");

  useEffect(() => {
    const handleCallback = async () => {
      const code = searchParams.get("code");
      const error = searchParams.get("error");

      if (error) {
        console.error("OAuth error:", error);
        setStatus("Authentication failed");
        setTimeout(() => {
          navigate("/?auth=failed");
        }, 2000);
        return;
      }

      if (!code) {
        console.error("No authorization code received");
        setStatus("No authorization code received");
        setTimeout(() => {
          navigate("/?auth=failed");
        }, 2000);
        return;
      }

      try {
        setStatus("Exchanging authorization code...");
        
        // Call the edge function to exchange code for tokens
        const { data, error: callbackError } = await supabase.functions.invoke("ml-callback", {
          body: { code },
        });

        if (callbackError) {
          console.error("Callback error:", callbackError);
          setStatus("Failed to exchange authorization code");
          setTimeout(() => {
            navigate("/?auth=failed");
          }, 2000);
          return;
        }

        if (data.success) {
          setStatus("Authentication successful! Redirecting...");
          setTimeout(() => {
            navigate("/?auth=success");
          }, 1500);
        } else {
          setStatus("Authentication failed");
          setTimeout(() => {
            navigate("/?auth=failed");
          }, 2000);
        }
      } catch (error) {
        console.error("Error during callback:", error);
        setStatus("An error occurred during authentication");
        setTimeout(() => {
          navigate("/?auth=failed");
        }, 2000);
      }
    };

    handleCallback();
  }, [searchParams, navigate]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="text-center space-y-4">
        <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto" />
        <h2 className="text-2xl font-semibold">{status}</h2>
        <p className="text-muted-foreground">Please wait while we complete the process</p>
      </div>
    </div>
  );
};

export default Callback;
