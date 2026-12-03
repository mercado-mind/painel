import { Menu } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";

/**
 * Barra superior do mobile (visão do cliente): botão ☰ que abre a gaveta lateral
 * (a própria AppSidebar, que no mobile vira um Sheet à esquerda). Some no desktop.
 */
export function MobileTopBar() {
  const { setOpenMobile } = useSidebar();
  return (
    <div
      className="md:hidden sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)", minHeight: "56px" }}
    >
      <button
        type="button"
        onClick={() => setOpenMobile(true)}
        aria-label="Abrir menu"
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 active:bg-slate-100"
      >
        <Menu className="h-5 w-5" />
      </button>
      <span className="font-bold tracking-tight text-slate-900">Mercado Mind</span>
    </div>
  );
}
