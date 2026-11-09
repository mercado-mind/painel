import { HelpCircle } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Ícone "?" que abre uma explicação curta. Funciona com toque e com mouse. */
export function Ajuda({ children, titulo, className }: { children: React.ReactNode; titulo?: string; className?: string }) {
  return <Popover>
    <PopoverTrigger asChild>
      <button type="button" aria-label={titulo ? `Ajuda: ${titulo}` : "Ajuda"} className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-blue-700 ${className || ""}`}><HelpCircle className="h-4 w-4" /></button>
    </PopoverTrigger>
    <PopoverContent className="w-72 space-y-1 p-3 text-[13px] leading-snug text-slate-700">{titulo && <p className="font-bold text-slate-900">{titulo}</p>}{children}</PopoverContent>
  </Popover>;
}
