import { useState } from "react";
import { HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type HelpSection = { title: string; items: string[] };

/** Janela de ajuda do painel (a mesma do Operacional). */
export function HelpDialog({ open, onOpenChange, title, description, sections }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; sections: HelpSection[] }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          {sections.map((section) => (
            <section key={section.title}>
              <h3 className="font-semibold text-slate-900">{section.title}</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-600">
                {section.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Texto de ajuda de um card: o que é, como calcula, de onde vem e os limites. */
export type HelpText = { what: string; how: string; source: string; limits?: string };

/** Ícone "?" que abre a explicação. */
export function HelpButton({ title, help, className }: { title: string; help?: HelpText; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!help) return null;
  const sections: HelpSection[] = [
    { title: "O que é", items: [help.what] },
    { title: "Como é calculado", items: [help.how] },
    { title: "De onde vem", items: [help.source] },
    ...(help.limits ? [{ title: "Limites e cuidados", items: help.limits.split("\n").filter(Boolean) }] : []),
  ];
  return (
    <>
      <Button type="button" variant="ghost" size="icon" className={cn("h-6 w-6 shrink-0 text-slate-400 hover:text-slate-700", className)} aria-label={`O que é: ${title}`} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
        <HelpCircle className="h-4 w-4" />
      </Button>
      <HelpDialog open={open} onOpenChange={setOpen} title={title} description="Como ler este número." sections={sections} />
    </>
  );
}
