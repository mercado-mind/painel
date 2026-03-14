import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { apiGet } from "@/lib/api";
import { AlertCircle, Megaphone, X, CheckCircle, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { Badge } from "@/components/ui/badge";

export function GlobalAnnouncements() {
  const { user, role } = useAuth();
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("dismissed_announcements");
      if (!saved || saved === "undefined") return [];
      return JSON.parse(saved);
    } catch (e) {
      return [];
    }
  });

  useEffect(() => {
    if (!user) return;
    fetchAnnouncements();
    
    // Refresh every 5 minutes
    const interval = setInterval(fetchAnnouncements, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [user]);

  const fetchAnnouncements = async () => {
    try {
      const response = await apiGet('/api/announcements');
      if (response && response.announcements) {
        // Filter active and relevant announcements
        const filtered = response.announcements.filter((ann: any) => {
          if (!ann.is_active) return false;
          
          // Role check
          const isTarget = ann.target_role === 'all' || 
                           ann.target_role === role || 
                           (ann.target_role === 'cliente' && (role === 'cliente' || role === 'cliente_saas'));
          
          if (!isTarget) return false;

          // SaaS exclusion check
          if (ann.exclude_saas && role === 'cliente_saas') return false;

          return true;
        });
        setAnnouncements(filtered);
      }
    } catch (err) {
      console.error("Error fetching global announcements:", err);
    }
  };

  const handleDismiss = (id: string) => {
    const newDismissed = [...dismissedIds, id];
    setDismissedIds(newDismissed);
    localStorage.setItem("dismissed_announcements", JSON.stringify(newDismissed));
  };

  const activeAnnouncements = announcements.filter(ann => !dismissedIds.includes(ann.id));

  if (activeAnnouncements.length === 0) return null;

  return (
    <div className="w-full space-y-3 mb-6 animate-in fade-in slide-in-from-top-4 duration-500">
      {activeAnnouncements.map((ann) => (
        <Alert 
          key={ann.id} 
          className="relative bg-white border-blue-100 shadow-sm border-l-4 border-l-blue-600 rounded-xl overflow-hidden py-4 pr-12"
        >
          <Megaphone className="h-5 w-5 text-blue-600" />
          <AlertTitle className="text-sm font-black text-slate-900 mb-1 flex items-center gap-2">
            {ann.title}
            <Badge className="bg-blue-50 text-blue-600 border-none text-[8px] font-black uppercase shadow-none">
              Aviso do Sistema
            </Badge>
          </AlertTitle>
          <AlertDescription className="text-slate-600 text-xs leading-relaxed">
            {ann.message}
          </AlertDescription>
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 text-slate-400 hover:text-slate-600 hover:bg-slate-50"
            onClick={() => handleDismiss(ann.id)}
          >
            <X className="h-4 w-4" />
          </Button>
        </Alert>
      ))}
    </div>
  );
}

