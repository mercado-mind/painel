import { useEffect, useRef, useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type ComboOption = { id: string; name: string };

/**
 * Combobox igual ao usado na criação de anúncio (create-zero): o dropdown abre
 * EMBAIXO do campo (não ao lado) e, quando `allowCustom`, deixa digitar um valor livre.
 *  - allowCustom=false (list/boolean do ML): só dá para escolher uma opção.
 *  - allowCustom=true  (string/number): pode digitar; as opções viram sugestões.
 */
export function AttributeCombobox({
  id,
  value,
  options,
  onChange,
  allowCustom,
  placeholder,
  disabled = false,
}: {
  id?: string;
  value: string;
  options: ComboOption[];
  onChange: (name: string, valueId: string | null) => void;
  allowCustom: boolean;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const filtered = options.filter((o) => o.name.toLowerCase().includes(search.toLowerCase()));
  const pick = (o: ComboOption) => {
    onChange(o.name, o.id || null);
    setSearch("");
    setOpen(false);
  };
  const useTyped = () => {
    onChange(search, null);
    setSearch("");
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <div
        className={cn(
          "flex h-10 items-center rounded-md border border-input bg-background px-3 text-sm ring-offset-background",
          open && "ring-2 ring-ring ring-offset-2",
          disabled && "pointer-events-none opacity-50",
        )}
        onClick={() => setOpen(true)}
      >
        <input
          id={id}
          className="flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
          placeholder={placeholder}
          value={open ? search : value}
          readOnly={!allowCustom && !open ? false : false}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            const v = e.target.value;
            setSearch(v);
            setOpen(true);
            if (allowCustom) onChange(v, null); // texto livre já vale enquanto digita
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && allowCustom && search) {
              e.preventDefault();
              useTyped();
            }
          }}
        />
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-60 overflow-y-auto rounded-md border bg-popover p-1 shadow-md">
          {filtered.map((o) => (
            <div
              key={o.id || o.name}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }}
              className={cn(
                "flex cursor-pointer items-center justify-between rounded-sm px-2 py-2 text-sm hover:bg-accent hover:text-accent-foreground",
                value === o.name && "bg-accent font-medium",
              )}
            >
              <span>{o.name}</span>
              {value === o.name && <Check className="h-4 w-4" />}
            </div>
          ))}
          {filtered.length === 0 && (
            allowCustom && search ? (
              <div onMouseDown={(e) => { e.preventDefault(); useTyped(); }} className="cursor-pointer rounded-sm px-2 py-2 text-sm hover:bg-accent">
                Usar “{search}”
              </div>
            ) : (
              <div className="px-2 py-2 text-sm text-muted-foreground">Nenhuma opção encontrada</div>
            )
          )}
        </div>
      )}
    </div>
  );
}
