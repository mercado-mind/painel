import React, { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Sparkles, Wand2, Upload, Eraser, Send, ChevronRight, Check, Image as ImageIcon, Camera, Ghost, UserPlus, X, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/dialog";

const ENGINE_URL = 'http://localhost:3000/api/ia/studio-processor';

type Mode = "edit" | "ghost" | "virtual" | "flat" | "remove_bg" | "ai_background" | "beautify" | "static_background" | "text_removal";

export default function GenerateImagePro() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);

  const [mode, setMode] = useState<Mode>("edit");
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ w: number, h: number } | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [toolToPreview, setToolToPreview] = useState<any>(null);
  const [exampleIndex, setExampleIndex] = useState(0);

  const [prompt, setPrompt] = useState("");
  const [ghostPrompt, setGhostPrompt] = useState("");
  const [beautifyMode, setBeautifyMode] = useState<"ai.auto" | "ai.food" | "ai.car">("ai.auto");
  const [virtualModel, setVirtualModel] = useState({ pose: "random", scene: "random", model: "avery" });
  const [removeBg, setRemoveBg] = useState(true);
  const [backgroundColor, setBackgroundColor] = useState("#FFFFFF");
  const [backgroundImage, setBackgroundImage] = useState<string | null>(null);
  const [bgType, setBgType] = useState<"color" | "image" | null>(null);
  const [shadowMode, setShadowMode] = useState<"none" | "ai.soft" | "ai.hard" | "ai.floating">("ai.soft");
  const [textRemovalMode, setTextRemovalMode] = useState<"ai.artificial" | "ai.natural" | "ai.all">("ai.artificial");

  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- FERRAMENTAS ---
  const aiTools = [
    {
      id: "edit",
      label: "Editar com IA",
      icon: Sparkles,
      desc: "Refine fotos reais",
      bg: "/antesxdepois/antesxdepois-editar-com-ia-antes.jpg",
      examples: [
        { before: "/antesxdepois/antesxdepois-editar-com-ia-antes.jpg", after: "/antesxdepois/antesxdepois-editar-com-ia-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-editar-com-ia-mesa-antes.jpg", after: "/antesxdepois/antesxdepois-editar-com-ia-mesa-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-editar-com-ia-cafeteria-antes.jpg", after: "/antesxdepois/antesxdepois-editar-com-ia-cafeteria-depois.jpg" }
      ]
    },
    {
      id: "ghost",
      label: "Manequim Fantasma",
      icon: Ghost,
      desc: "Efeito 3D para roupas",
      bg: "/antesxdepois/antesxdepois-manequin-fantasm-blusa-antes.jpg",
      examples: [
        { before: "/antesxdepois/antesxdepois-manequin-fantasm-blusa-antes.jpg", after: "/antesxdepois/antesxdepois-manequin-fantasm-blusa-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-manequin-fantasm-calca-antes.jpg", after: "/antesxdepois/antesxdepois-manequin-fantasm-calca-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-manequin-fantasm-blusa-azul-vermelha-antes.jpg", after: "/antesxdepois/antesxdepois-manequin-fantasm-blusa-azul-vermelha-depois.jpg" }
      ]
    },
    {
      id: "virtual",
      label: "Modelo Virtual",
      icon: UserPlus,
      desc: "Vestir em modelos humanos",
      bg: "/antesxdepois/antesxdepois-modelo-ia-antes.jpg",
      examples: [
        { before: "/antesxdepois/antesxdepois-modelo-ia-antes.jpg", after: "/antesxdepois/antesxdepois-modelo-ia-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-modelo-ia-jaqueta-antes.jpg", after: "/antesxdepois/antesxdepois-modelo-ia-jaqueta-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-modelo-ia-camisa-antes.jpg", after: "/antesxdepois/antesxdepois-modelo-ia-camisa-depois.jpg" }
      ]
    },
    {
      id: "flat",
      label: "Vista de Cima",
      icon: Camera,
      desc: "Estilo Flat Lay estúdio",
      bg: "/antesxdepois/antesxdepois-vista-de-cima-antes.jpg",
      examples: [
        { before: "/antesxdepois/antesxdepois-vista-de-cima-antes.jpg", after: "/antesxdepois/antesxdepois-vista-de-cima-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-vista-de-cima-camiseta-antes.jpg", after: "/antesxdepois/antesxdepois-vista-de-cima-camiseta-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-vista-de-cima-calca-antes.jpg", after: "/antesxdepois/antesxdepois-vista-de-cima-calca-depois.jpg" }
      ]
    },
    {
      id: "remove_bg",
      label: "Remover Fundo",
      icon: Eraser,
      desc: "Remoção instantânea",
      bg: "/antesxdepois/antesxdepois-remover-fundo-antes.jpg",
      examples: [
        { before: "/antesxdepois/antesxdepois-remover-fundo-antes.jpg", after: "/antesxdepois/antesxdepois-remover-fundo-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-remover-fundo-tenis-antes.jpg", after: "/antesxdepois/antesxdepois-remover-fundo-tenis-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-remover-fundo-tenis-nike-antes.jpg", after: "/antesxdepois/antesxdepois-remover-fundo-tenis-nike-depois.jpg" }
      ]
    },
    {
      id: "ai_background",
      label: "Cenário com IA",
      icon: Camera,
      desc: "Gere cenários únicos",
      bg: "/antesxdepois/antesxdepois-editar-com-ia-cafeteria-antes.jpg",
      examples: [
        { before: "/antesxdepois/antesxdepois-editar-com-ia-cafeteria-antes.jpg", after: "/antesxdepois/antesxdepois-editar-com-ia-cafeteria-depois.jpg" }
      ]
    },
    {
      id: "beautify",
      label: "Embelezador IA",
      icon: Wand2,
      desc: "Toque Final Estético",
      bg: "/antesxdepois/antesxdepois-embelezar-esmalte-antes.jpg",
      examples: [
        { before: "/antesxdepois/antesxdepois-embelezar-esmalte-antes.jpg", after: "/antesxdepois/antesxdepois-embelezar-esmalte-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-embelezar-blusa-antes.jpg", after: "/antesxdepois/antesxdepois-embelezar-blusa-depois.jpg" },
        { before: "/antesxdepois/antesxdepois-embelezar-comida-antes.jpg", after: "/antesxdepois/antesxdepois-embelezar-comida-depois.jpg" }
      ]
    },
    {
      id: "static_background",
      label: "Fundo Estático",
      icon: ImageIcon,
      desc: "Cor sólida ou Imagem",
      bg: "/antesxdepois/antesxdepois-remover-fundo-tenis-depois.jpg",
      examples: [
        { before: "/antesxdepois/antesxdepois-remover-fundo-tenis-antes.jpg", after: "/antesxdepois/antesxdepois-remover-fundo-tenis-depois.jpg" }
      ]
    },
    {
      id: "text_removal",
      label: "Remover Texto",
      icon: Eraser,
      desc: "Limpeza de Marcas d'água",
      bg: "/antesxdepois/antesxdepois-remover-fundo-tenis-antes.jpg",
      examples: [
        { before: "/antesxdepois/antesxdepois-remover-fundo-tenis-antes.jpg", after: "/antesxdepois/antesxdepois-remover-fundo-tenis-depois.jpg" }
      ]
    },
  ] as const;

  // --- CATÁLOGO REAL (VALORES EXATOS DO HTML) ---
  const allModels = [
    { id: "avery", label: "Avery", img: "/modelo/model-avery.jpg" },
    { id: "sam", label: "Sam", img: "/modelo/model-sam.jpg" },
    { id: "taylor", label: "Taylor", img: "/modelo/model-taylor.jpg" },
    { id: "kendall", label: "Kendall", img: "/modelo/model-kendall.jpg" },
    { id: "jordan", label: "Jordan", img: "/modelo/model-jordan.jpg" },
    { id: "casey", label: "Casey", img: "/modelo/model-casey.jpg" },
    { id: "maya", label: "Maya", img: "/modelo/model-maya.jpg" },
    { id: "reece", label: "Reece", img: "/modelo/model-reece.jpg" },
    { id: "lena", label: "Lena", img: "/modelo/model-lena.jpg" },
    { id: "julia", label: "Julia", img: "/modelo/model-julia.jpg" },
    { id: "jackson", label: "Jackson", img: "/modelo/model-jackson.jpg" },
    { id: "sophia", label: "Sophia", img: "/modelo/model-shopia.jpg" },
    { id: "emma", label: "Emma", img: "/modelo/model-emma.jpg" },
    { id: "ava", label: "Ava", img: "/modelo/model-ava.jpg" },
    { id: "zoe", label: "Zoe", img: "/modelo/model-zoe.jpg" },
    { id: "fiona", label: "Fiona", img: "/modelo/model-fiona.jpg" },
  ];

  const allScenes = [
    { id: "random", label: "Aleatória", img: "/cenas/cena-aleatoria.jpg" },
    { id: "street", label: "Rua", img: "/cenas/cena-rua.jpg" },
    { id: "bedroom", label: "Quarto", img: "/cenas/cena-quarto.jpg" },
    { id: "sunset", label: "Pôr do Sol", img: "/cenas/cena-por-do-sol.jpg" },
    { id: "factory", label: "Fábrica", img: "/cenas/cena-fabrica.jpg" },
    { id: "studio", label: "Estúdio", img: "/cenas/cena-studio.jpg" },
    { id: "coloredstudio", label: "Colorido", img: "/cenas/cena-studio-colorido.jpg" },
    { id: "concretestudio", label: "Concreto", img: "/cenas/cena-studio-concreto.jpg" },
    { id: "beach", label: "Praia", img: "/cenas/cena-praia.jpg" },
    { id: "tropical", label: "Tropical", img: "/cenas/cena-tropical.jpg" },
    { id: "library", label: "Biblioteca", img: "/cenas/cena-biblioteca.jpg" },
    { id: "forest", label: "Floresta", img: "/cenas/cena-floresta.jpg" },
    { id: "businessdistrict", label: "Comercial", img: "/cenas/cena-distrito-comercial.jpg" },
    { id: "countryside", label: "Interior", img: "/cenas/cena-interior.jpg" },
    { id: "flowers", label: "Flores", img: "/cenas/cena-flores.jpg" },
    { id: "goldenlight", label: "Luz Dourada", img: "/cenas/cena-luz-dourada.jpg" },
    { id: "mountain", label: "Montanha", img: "/cenas/cena-montanha.jpg" },
    { id: "pool", label: "Piscina", img: "/cenas/cena-piscina.jpg" },
    { id: "latincity", label: "Latina", img: "/cenas/cena-cidade-latina.jpg" },
    { id: "cafe", label: "Café", img: "/cenas/cena-cafe.jpg" },
    { id: "asiancity", label: "Asiática", img: "/cenas/cena-cidade-asiatica.jpg" },
    { id: "nightlights", label: "Noite", img: "/cenas/cena-luzes-noturnas.jpg" },
    { id: "desert", label: "Deserto", img: "/cenas/cena-deserto.jpg" },
  ];

  const allPoses = [
    { id: "random", label: "Aleatória", img: "/poses/pose-aleatoria.jpg" },
    { id: "standing", label: "Em Pé", img: "/poses/pose-standing.webp" },
    { id: "34turn", label: "3/4 Turn", img: "/poses/pose-34-turn.webp" },
    { id: "powerstance", label: "Power", img: "/poses/pose-power.webp" },
    { id: "walkingforward", label: "Andando", img: "/poses/pose-walking.webp" },
    { id: "handinpocket", label: "Mão Bolso", img: "/poses/pose-handingpocket.webp" },
    { id: "crossedarms", label: "Cruzado", img: "/poses/pose-crossdar.webp" },
    { id: "back", label: "Costas", img: "/poses/pose-back.jpg" },
    { id: "overtheshoulder", label: "Sobre Ombro", img: "/poses/pose-overtheshoulde.jpg" },
    { id: "seated", label: "Sentado", img: "/poses/pose-seated.jpg" },
    { id: "playfulspin", label: "Giro", img: "/poses/pose-playfulspin.jpg" },
    { id: "adjustingclothing", label: "Ajustando", img: "/poses/pose-adjustingclothing.jpg" },
  ];

  const processImage = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          
          // Max size safety (4K) but maintaining aspect ratio
          const MAX_SIZE = 4096;
          if (width > MAX_SIZE || height > MAX_SIZE) {
            if (width > height) {
              height = Math.round((height * MAX_SIZE) / width);
              width = MAX_SIZE;
            } else {
              width = Math.round((width * MAX_SIZE) / height);
              height = MAX_SIZE;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = 'white';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            // Convert to a clean, 8-bit high-quality JPEG
            resolve(canvas.toDataURL('image/jpeg', 0.95));
          }
        };
        img.src = e.target?.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLoading(true);
      try {
        const optimized = await processImage(file);
        setOriginalImage(optimized);
        
        const img = new Image();
        img.onload = () => {
          setDimensions({ w: img.width, h: img.height });
          setActiveStep(2);
          setLoading(false);
        };
        img.src = optimized;
      } catch (err) {
        toast({ title: "ERRO", description: "Veja o formato da sua foto.", variant: "destructive" });
        setLoading(false);
      }
    }
  };

  const handleGenerate = async () => {
    if (!originalImage) return toast({ title: "Ops!", description: "Imagem ausente." });

    try {
      setLoading(true);

      const options: any = {
        removeBackground: mode === "remove_bg" || mode === "ai_background" || mode === "static_background",
        padding: "0",
        scaling: "fit",
        horizontalAlignment: "center",
        verticalAlignment: "center",
        referenceBox: "originalImage",
      };

      const getRandom = (arr: any[]) => {
        const items = arr.filter(i => i.id !== 'random');
        return items[Math.floor(Math.random() * items.length)].id;
      };

      if (mode === "virtual") {
        options['virtualModel.mode'] = 'ai.auto';
        options['virtualModel.model.preset.name'] = virtualModel.model === 'random' ? getRandom(allModels) : virtualModel.model;
        options['virtualModel.scene.preset.name'] = virtualModel.scene === 'random' ? getRandom(allScenes) : virtualModel.scene;
        options['virtualModel.pose'] = virtualModel.pose === 'random' ? getRandom(allPoses) : virtualModel.pose;

        // DETERMINAR O FORMATO BASEADO NA FOTO ORIGINAL
        options['virtualModel.size'] = dimensions && (dimensions.h / dimensions.w > 1.1) ? 'PORTRAIT_HD_4_3' : 'SQUARE_HD';
        options['removeBackground'] = false;
        options['shadow.mode'] = "ai.soft";
      } else if (mode === "ghost") {
        options['ghostMannequin.mode'] = 'ai.auto';
        if (ghostPrompt) options['ghostMannequin.prompt'] = ghostPrompt;
        options['removeBackground'] = false;
        options['shadow.mode'] = "ai.soft";
      } else if (mode === "edit") {
        options['editWithAI.mode'] = 'ai.auto';
        options['editWithAI.prompt'] = prompt || 'refine';
        options['removeBackground'] = false;
      } else if (mode === "flat") {
        options['flatLay.mode'] = 'ai.auto';
        options['removeBackground'] = false;
      } else if (mode === "ai_background") {
        options['background.prompt'] = prompt || 'professional product photography';
        options['background.expandPrompt.mode'] = 'ai.auto';
        options['background.seed'] = 117879368;
        options['removeBackground'] = true;
        options['shadow.mode'] = "ai.soft";
      } else if (mode === "beautify") {
        options['beautify.mode'] = beautifyMode;
        options['beautify.seed'] = 117879368;
        options['removeBackground'] = false;
      } else if (mode === "static_background") {
        options['removeBackground'] = true;
        if (bgType === "image" && backgroundImage) {
          options['background.imageBase64'] = backgroundImage;
          // Garantir que não envie cor se for imagem
          delete options['background.color'];
        } else if (bgType === "color") {
          options['background.color'] = backgroundColor.replace("#", "");
          // Garantir que não envie imagem se for cor
          delete options['background.imageBase64'];
        }
        options['shadow.mode'] = "ai.soft";
      } else if (mode === "text_removal") {
        options['textRemoval.mode'] = textRemovalMode;
        options['removeBackground'] = false;
        delete options['shadow.mode'];
      }

      const res = await fetch(ENGINE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", 'ngrok-skip-browser-warning': 'true' },
        body: JSON.stringify({ imageBase64: originalImage, options })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.details || "Erro no processamento");
      }
      const data = await res.json();
      setProcessedImage(data.imageBase64);
      setActiveStep(3);
    } catch (err: any) {
      toast({ title: "ERRO", description: "Veja o formato da sua foto.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col animate-in fade-in duration-500">

      {/* Header Padrão Sistema (Igual Suporte) */}
      <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
        <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">Estúdio Pro</h1>
          </div>
        </div>
      </div>

      <div className="flex-1 p-4 md:p-8 space-y-6 md:space-y-8 bg-slate-50/50 min-h-screen">

        {activeStep === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {aiTools.map((tool) => (
              <div
                key={tool.id}
                onClick={() => {
                  setToolToPreview(tool);
                  setShowPreviewModal(true);
                }}
                className="group cursor-pointer bg-white border border-slate-100 rounded-3xl p-8 hover:border-[#0F182C] hover:shadow-xl transition-all flex flex-col items-center text-center space-y-4"
              >
                <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center group-hover:bg-[#0F182C] transition-colors">
                  <tool.icon className="w-8 h-8 text-blue-600 group-hover:text-white" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-slate-900 text-lg group-hover:text-blue-600 transition-colors uppercase tracking-tight">{tool.label}</h3>
                  <p className="text-slate-400 text-[10px] font-bold leading-relaxed uppercase tracking-tighter">{tool.desc}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* MODAL DE PREVIEW COMPACTO COM CARROSSEL */}
        <Dialog open={showPreviewModal} onOpenChange={(open) => { setShowPreviewModal(open); if (!open) setExampleIndex(0); }}>
          <DialogContent className="max-w-2xl rounded-3xl p-0 overflow-hidden border-none shadow-2xl bg-white">
            <div className="flex flex-col">
              <div className="relative aspect-video overflow-hidden bg-slate-50 group/carousel">

                {toolToPreview?.examples ? (
                  <div className="h-full w-full flex">
                    <div className="flex-1 relative border-r border-white/20">
                      <img src={toolToPreview.examples[exampleIndex].before} className="w-full h-full object-cover" alt="Antes" />
                      <div className="absolute top-4 left-4 bg-black/40 backdrop-blur-md px-4 py-1.5 rounded-full text-[10px] font-black text-white uppercase tracking-widest border border-white/20">ANTES</div>
                    </div>
                    <div className="flex-1 relative">
                      <img src={toolToPreview.examples[exampleIndex].after} className="w-full h-full object-cover" alt="Depois" />
                      <div className="absolute top-4 right-4 bg-blue-600/60 backdrop-blur-md px-4 py-1.5 rounded-full text-[10px] font-black text-white uppercase tracking-widest border border-white/20">DEPOIS</div>
                    </div>

                    {/* SETAS DO CARROSSEL */}
                    {toolToPreview.examples.length > 1 && (
                      <>
                        <button
                          onClick={() => setExampleIndex((prev) => (prev > 0 ? prev - 1 : toolToPreview.examples.length - 1))}
                          className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 rounded-full flex items-center justify-center shadow-lg hover:bg-white transition-all z-10"
                        >
                          <ChevronRight className="w-5 h-5 rotate-180" />
                        </button>
                        <button
                          onClick={() => setExampleIndex((prev) => (prev < toolToPreview.examples.length - 1 ? prev + 1 : 0))}
                          className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 rounded-full flex items-center justify-center shadow-lg hover:bg-white transition-all z-10"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <img src={toolToPreview?.bg} className="w-full h-full object-cover" alt="Preview" />
                )}
              </div>

              <div className="p-8 flex flex-col items-center gap-4">
                <div className="text-center">
                  <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tighter">{toolToPreview?.label}</h2>
                  <div className="flex items-center justify-center gap-3 mt-1">
                    <div className="h-px w-8 bg-slate-100"></div>
                    <p className="text-slate-400 text-[10px] font-black uppercase tracking-[3px]">{toolToPreview?.desc}</p>
                    <div className="h-px w-8 bg-slate-100"></div>
                  </div>
                </div>

                <Button
                  onClick={() => {
                    setMode(toolToPreview.id);
                    setShowPreviewModal(false);
                    setActiveStep(2);
                  }}
                  className="w-full h-14 rounded-2xl bg-[#0F182C] text-white font-black uppercase tracking-[3px] text-xs hover:scale-[1.02] transition-transform active:scale-95 shadow-xl shadow-slate-200"
                >
                  Prosseguir para o Estúdio
                </Button>

                {toolToPreview?.examples?.length > 1 && (
                  <div className="flex gap-1.5">
                    {toolToPreview.examples.map((_: any, i: number) => (
                      <div key={i} className={cn("w-1.5 h-1.5 rounded-full transition-all", i === exampleIndex ? "bg-blue-600 w-4" : "bg-slate-200")} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {activeStep === 2 && (
          <div className="space-y-8 animate-in fade-in slide-in-from-top-4 duration-700">
            <Button
              variant="ghost"
              onClick={() => { setActiveStep(1); setOriginalImage(null); setBgType(null); }}
              className="flex items-center gap-2 text-slate-400 font-black uppercase text-[10px] tracking-widest hover:text-[#0F182C] group"
            >
              <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-all">←</div>
              Voltar para Opções
            </Button>

            {/* AREA SUPERIOR: PREVIEW DA FOTO ORIGINAL */}
            <div className="flex flex-col items-center gap-6 pt-2">
              {!originalImage ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full max-w-lg h-[240px] border-4 border-dashed border-slate-100 bg-white rounded-[3.5rem] flex flex-col items-center justify-center cursor-pointer hover:bg-white hover:border-blue-600 hover:shadow-2xl transition-all group overflow-hidden relative"
                >
                  <div className="p-6 bg-slate-50 rounded-full group-hover:bg-[#0F182C] group-hover:scale-110 transition-all duration-500 shadow-sm">
                    <Upload className="w-10 h-10 text-slate-300 group-hover:text-white" />
                  </div>
                  <h3 className="text-xl font-black text-[#0F182C] mt-6 tracking-tight uppercase">Upload da sua Foto</h3>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Arraste ou clique para selecionar</p>
                  <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*" />
                </div>
              ) : (
                <div className="w-full max-w-lg flex flex-col items-center gap-8 group/preview">
                  <div className="relative aspect-square w-full max-w-[420px] bg-white rounded-[4rem] shadow-[0_50px_100px_-20px_rgba(15,24,44,0.1)] p-5 border border-slate-50/50 overflow-hidden text-center group-hover/preview:shadow-2xl transition-all duration-500">
                    <img src={originalImage} className="w-full h-full object-contain rounded-[3rem]" />
                    <button 
                      onClick={() => { setOriginalImage(null); setBgType(null); }} 
                      className="absolute top-8 right-8 w-12 h-12 bg-white/90 backdrop-blur-md text-red-500 rounded-2xl shadow-xl flex items-center justify-center hover:bg-red-500 hover:text-white hover:scale-110 active:scale-95 transition-all outline-none"
                    >
                      <X className="w-6 h-6" />
                    </button>
                    <div className="absolute inset-x-0 bottom-8">
                       <span className="bg-black/40 backdrop-blur-md text-[8px] font-black text-white px-4 py-1.5 rounded-full uppercase tracking-[3px] border border-white/20">Foto Original Carregada</span>
                    </div>
                  </div>
                  
                  <Button
                    onClick={handleGenerate}
                    disabled={loading}
                    className={cn(
                      "h-20 w-80 rounded-full text-white text-lg font-black uppercase tracking-[5px] shadow-[0_20px_40px_-10px_rgba(37,99,235,0.4)] active:scale-95 transition-all group relative overflow-hidden",
                      loading ? "bg-slate-800" : "bg-[#0F182C] hover:bg-blue-700 hover:shadow-blue-200"
                    )}
                  >
                    {loading ? (
                      <div className="flex items-center gap-3">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span>PROCESSANDO...</span>
                      </div>
                    ) : (
                      "INICIAR PRODUÇÃO"
                    )}
                    <Sparkles className="absolute right-8 w-5 h-5 opacity-0 group-hover:opacity-100 group-hover:translate-x-2 transition-all" />
                  </Button>
                </div>
              )}
            </div>

            {/* CONFIGURAÇÕES ESPECÍFICAS DE CADA MODO */}
            <div className="mt-12">
              {mode === "virtual" && (
                <div className="space-y-16 max-w-5xl mx-auto">
                  <section className="space-y-6">
                    <header className="flex justify-between items-end border-b-2 border-slate-100 pb-3">
                      <h4 className="text-xs font-black uppercase tracking-[4px] text-[#0F182C]">1. Escolha o Modelo Principal</h4>
                      <span className="text-[10px] font-bold text-slate-400">SELECIONADO: {virtualModel.model.toUpperCase()}</span>
                    </header>
                    <div className="flex gap-6 overflow-x-auto pb-6 snap-x scrollbar-hide px-2">
                      {allModels.map(m => (
                        <div
                          key={m.id}
                          onClick={() => setVirtualModel({ ...virtualModel, model: m.id })}
                          className={cn(
                            "flex-shrink-0 w-40 h-56 rounded-[3rem] overflow-hidden cursor-pointer snap-start border-4 transition-all relative block group/card",
                            virtualModel.model === m.id ? "border-blue-600 shadow-2xl scale-105" : "border-white opacity-50 hover:opacity-100 shadow-md grayscale hover:grayscale-0"
                          )}
                        >
                          <img src={m.img} className="w-full h-full object-cover transition-transform duration-700 group-hover/card:scale-110" />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 p-4">
                            <span className="text-white text-[10px] font-black block text-center uppercase tracking-[2px]">{m.label}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-6">
                    <header className="flex justify-between items-end border-b-2 border-slate-100 pb-3">
                      <h4 className="text-xs font-black uppercase tracking-[4px] text-[#0F182C]">2. Estilo de Pose</h4>
                    </header>
                    <div className="flex gap-6 overflow-x-auto pb-6 snap-x scrollbar-hide px-2">
                      {allPoses.map(p => (
                        <div
                          key={p.id}
                          onClick={() => setVirtualModel({ ...virtualModel, pose: p.id })}
                          className={cn(
                            "flex-shrink-0 w-36 h-36 rounded-[2.5rem] overflow-hidden cursor-pointer snap-start border-4 transition-all relative group",
                            virtualModel.pose === p.id ? "border-blue-600 shadow-2xl scale-105" : "border-white opacity-50 hover:opacity-100 shadow-md"
                          )}
                        >
                          <img src={p.img} className="w-full h-full object-cover" />
                          <div className="absolute inset-0 bg-black/30 group-hover:bg-transparent transition-colors" />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 p-3">
                            <span className="text-white text-[9px] font-black block text-center uppercase tracking-tighter">{p.label}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-6">
                    <header className="flex justify-between items-end border-b-2 border-slate-100 pb-3">
                      <h4 className="text-xs font-black uppercase tracking-[4px] text-[#0F182C]">3. Ambiente & Cenário</h4>
                    </header>
                    <div className="flex gap-6 overflow-x-auto pb-6 snap-x scrollbar-hide px-2">
                      {allScenes.map(c => (
                        <div
                          key={c.id}
                          onClick={() => setVirtualModel({ ...virtualModel, scene: c.id })}
                          className={cn(
                            "flex-shrink-0 w-72 h-44 rounded-[3rem] overflow-hidden cursor-pointer snap-start border-4 transition-all relative group",
                            virtualModel.scene === c.id ? "border-blue-600 shadow-2xl scale-105" : "border-white opacity-50 hover:opacity-100 shadow-md"
                          )}
                        >
                          <img src={c.img} className="w-full h-full object-cover grayscale-[0.5] group-hover:grayscale-0 transition-all duration-700 hover:scale-110" />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 p-5">
                            <span className="text-white text-[11px] font-black block text-center uppercase tracking-[5px]">{c.label}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {mode === "beautify" && (
                <div className="space-y-12 max-w-2xl mx-auto">
                  <section className="space-y-6">
                    <header className="flex justify-between items-end border-b-2 border-slate-100 pb-3">
                      <h4 className="text-xs font-black uppercase tracking-[4px] text-[#0F182C]">Tipo de Objeto</h4>
                    </header>
                    <div className="grid grid-cols-3 gap-6">
                      {[
                        { id: "ai.auto", label: "Automático" },
                        { id: "ai.food", label: "Alimentos" },
                        { id: "ai.car", label: "Veículos" }
                      ].map(opt => (
                        <div
                          key={opt.id}
                          onClick={() => setBeautifyMode(opt.id as any)}
                          className={cn(
                            "p-6 rounded-[2rem] border-4 text-center cursor-pointer transition-all uppercase font-black text-[11px] tracking-widest",
                            beautifyMode === opt.id ? "border-blue-600 bg-blue-50 text-blue-600 shadow-xl" : "border-slate-50 bg-white text-slate-400 hover:border-slate-100 hover:text-slate-500"
                          )}
                        >
                          {opt.label}
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {mode === "static_background" && (
                <div className="space-y-12 max-w-4xl mx-auto">
                  <section className="space-y-12">
                    <header className="flex flex-col items-center gap-6 border-b-2 border-slate-50 pb-10 text-center">
                      <h4 className="text-sm font-black uppercase tracking-[6px] text-[#0F182C]">Ambiente do Produto</h4>
                      
                      {bgType === null ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full max-w-3xl mt-10 animate-in fade-in zoom-in duration-500">
                          <div 
                            onClick={() => setBgType("color")}
                            className="group cursor-pointer bg-white border-4 border-slate-50 rounded-[4rem] p-12 hover:border-blue-600 hover:shadow-[0_40px_80px_-15px_rgba(37,99,235,0.15)] transition-all flex flex-col items-center gap-8 relative overflow-hidden"
                          >
                            <div className="w-24 h-24 bg-slate-50 rounded-[3rem] flex items-center justify-center group-hover:bg-blue-600 group-hover:scale-110 transition-all duration-500 shadow-sm">
                              <div className="w-12 h-12 rounded-full bg-gradient-to-br from-red-400 via-emerald-400 to-amber-400 shadow-inner group-hover:shadow-white/20" />
                            </div>
                            <div className="text-center">
                              <span className="text-xl font-black uppercase tracking-[4px] text-[#0F182C] block">Cor Sólida</span>
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-2 block opacity-60">Visual Clean & Minimalista</span>
                            </div>
                            <div className="absolute top-0 right-0 p-8 opacity-5">
                               <Sparkles className="w-20 h-20" />
                            </div>
                          </div>

                          <div 
                            onClick={() => setBgType("image")}
                            className="group cursor-pointer bg-white border-4 border-slate-50 rounded-[4rem] p-12 hover:border-blue-600 hover:shadow-[0_40px_80px_-15px_rgba(15,24,44,0.15)] transition-all flex flex-col items-center gap-8 relative overflow-hidden"
                          >
                            <div className="w-24 h-24 bg-slate-50 rounded-[3rem] flex items-center justify-center group-hover:bg-[#0F182C] group-hover:scale-110 transition-all duration-500 shadow-sm">
                              <ImageIcon className="w-12 h-12 text-slate-300 group-hover:text-white" />
                            </div>
                            <div className="text-center">
                              <span className="text-xl font-black uppercase tracking-[4px] text-[#0F182C] block">Personalizar</span>
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-2 block opacity-60">Escolher Foto de Fundo</span>
                            </div>
                            <div className="absolute top-0 right-0 p-8 opacity-5">
                               <ImageIcon className="w-20 h-20" />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-6 w-full animate-in slide-in-from-top-2 duration-500">
                          <div className="flex bg-slate-100/80 backdrop-blur-md p-2 rounded-[2rem] gap-3 shadow-inner">
                            <button
                              onClick={() => setBgType("color")}
                              className={cn(
                                "px-10 py-3.5 rounded-[1.5rem] text-[11px] font-black uppercase tracking-[2px] transition-all",
                                bgType === "color" ? "bg-white text-[#0F182C] shadow-lg scale-[1.02]" : "text-slate-400 hover:text-slate-600"
                              )}
                            >
                              Cor Sólida
                            </button>
                            <button
                              onClick={() => setBgType("image")}
                              className={cn(
                                "px-10 py-3.5 rounded-[1.5rem] text-[11px] font-black uppercase tracking-[2px] transition-all",
                                bgType === "image" ? "bg-white text-[#0F182C] shadow-lg scale-[1.02]" : "text-slate-400 hover:text-slate-600"
                              )}
                            >
                              Fundo Custom
                            </button>
                          </div>
                          <button 
                            onClick={() => { setBgType(null); setBackgroundImage(null); }}
                            className="text-[10px] font-black uppercase text-slate-300 hover:text-blue-600 tracking-[5px] transition-all flex items-center gap-2 group"
                          >
                            <ChevronRight className="w-4 h-4 rotate-180 group-hover:-translate-x-1 transition-transform" /> Voltar para o Início
                          </button>
                        </div>
                      )}
                    </header>
                    
                    {bgType !== null && (
                      <div className="flex justify-center max-w-4xl mx-auto">
                        {bgType === "color" ? (
                          <div className="space-y-10 w-full animate-in fade-in slide-in-from-bottom-8 duration-700">
                            <h5 className="text-[10px] font-black uppercase tracking-[5px] text-slate-300 text-center">Selecione uma Paleta Especial</h5>
                            <div className="flex flex-wrap gap-5 justify-center">
                              {["#FFFFFF", "#F8F9FA", "#F0F0F0", "#E0E0E0", "#999999", "#333333", "#0F182C", "#FF4F58", "#00C389", "#1E90FF", "#FFB100", "#FF00FF"].map(color => (
                                <button
                                  key={color}
                                  onClick={() => setBackgroundColor(color)}
                                  className={cn(
                                    "w-16 h-16 rounded-[2rem] border-4 transition-all hover:scale-110 active:scale-95 shadow-md hover:shadow-xl",
                                    backgroundColor === color ? "border-blue-600 scale-110 shadow-blue-100" : "border-white shadow-slate-100"
                                  )}
                                  style={{ backgroundColor: color }}
                                />
                              ))}
                              <div className="relative">
                                <input
                                  type="color"
                                  value={backgroundColor}
                                  onChange={(e) => setBackgroundColor(e.target.value)}
                                  className="w-16 h-16 rounded-[2rem] border-4 border-white shadow-md cursor-pointer hover:scale-110 transition-all opacity-0 absolute inset-0 z-10"
                                />
                                <div 
                                  className="w-16 h-16 rounded-[2rem] border-4 border-white shadow-md flex items-center justify-center bg-gradient-to-br from-red-400 via-green-400 to-blue-400"
                                >
                                  <Sparkles className="w-8 h-8 text-white mix-blend-overlay" />
                                </div>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-10 w-full animate-in fade-in slide-in-from-bottom-8 duration-700">
                            <h5 className="text-[10px] font-black uppercase tracking-[5px] text-slate-300 text-center">Arraste ou Selecione o Fundo</h5>
                            <div
                              onClick={() => {
                                const input = document.createElement('input');
                                input.type = 'file';
                                input.accept = 'image/*';
                                input.onchange = async (e: any) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    setLoading(true);
                                    try {
                                      const optimized = await processImage(file);
                                      setBackgroundImage(optimized);
                                    } catch (err) {
                                      toast({ title: "ERRO", description: "Veja o formato da sua foto.", variant: "destructive" });
                                    } finally {
                                      setLoading(false);
                                    }
                                  }
                                };
                                input.click();
                              }}
                              className={cn(
                                "w-full max-w-2xl mx-auto h-72 border-4 border-dashed rounded-[4rem] flex flex-col items-center justify-center cursor-pointer transition-all overflow-hidden relative group shadow-inner bg-slate-50/50",
                                backgroundImage ? "border-blue-600 bg-blue-50/50" : "border-slate-100 hover:border-blue-300 hover:bg-white"
                              )}
                            >
                              {backgroundImage ? (
                                <>
                                  <img src={backgroundImage} className="h-full w-full object-cover rounded-[3.5rem]" />
                                  <div className="absolute inset-0 bg-[#0F182C]/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center backdrop-blur-sm">
                                    <RefreshCw className="w-12 h-12 text-white animate-spin-slow mb-4" />
                                    <span className="text-white text-[10px] font-extrabold uppercase tracking-widest">Trocar Fundo</span>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="w-20 h-20 bg-white rounded-[2.5rem] shadow-xl flex items-center justify-center mb-6 group-hover:bg-blue-600 group-hover:scale-110 transition-all duration-500">
                                    <Upload className="w-10 h-10 text-slate-100 group-hover:text-white" />
                                  </div>
                                  <span className="text-[11px] font-black uppercase text-slate-300 tracking-[4px]">Vincular Foto de Fundo</span>
                                </>
                              )}
                            </div>
                            {backgroundImage && (
                              <div className="flex justify-center">
                                <button onClick={() => setBackgroundImage(null)} className="text-[10px] font-black uppercase text-red-400 hover:text-red-600 tracking-widest flex items-center gap-2 px-6 py-2 rounded-full hover:bg-red-50 transition-colors">
                                  <X className="w-4 h-4" /> Remover Imagem
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  <section className="space-y-8 flex flex-col items-center bg-blue-50/30 p-12 rounded-[4rem] border border-blue-50 mx-auto max-w-4xl">
                    <header className="flex flex-col items-center gap-2">
                       <div className="w-14 h-14 bg-blue-600 rounded-2xl flex items-center justify-center shadow-lg shadow-blue-200 mb-4">
                         <Check className="w-8 h-8 text-white" />
                       </div>
                       <h4 className="text-sm font-black uppercase tracking-[3px] text-blue-600">Sombra Realista Estúdio ATIVA</h4>
                    </header>
                    <div className="text-center max-w-md">
                        <p className="text-xs text-slate-400 font-bold leading-relaxed">
                          Utilizando o motor <span className="text-blue-600">ai.soft</span>. A sombra se adaptará automaticamente ao fundo escolhido para garantir profundidade comercial.
                        </p>
                    </div>
                  </section>
                </div>
              )}

              {mode === "text_removal" && (
                <div className="space-y-12 max-w-2xl mx-auto">
                  <section className="space-y-6">
                    <header className="flex justify-between items-end border-b-2 border-slate-100 pb-3">
                      <h4 className="text-xs font-black uppercase tracking-[4px] text-[#0F182C]">Tipo de Texto para Remover</h4>
                    </header>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {[
                        { id: "ai.artificial", label: "Artificial", desc: "Marcas, logos" },
                        { id: "ai.natural", label: "Natural", desc: "Placas, murais" },
                        { id: "ai.all", label: "Tudo", desc: "Ambos os tipos" }
                      ].map(opt => (
                        <div
                          key={opt.id}
                          onClick={() => setTextRemovalMode(opt.id as any)}
                          className={cn(
                            "p-6 rounded-[2rem] border-4 cursor-pointer transition-all flex flex-col items-center gap-2",
                            textRemovalMode === opt.id ? "border-blue-600 bg-blue-50 text-blue-600 shadow-xl" : "border-slate-50 bg-white text-slate-400 hover:border-slate-100"
                          )}
                        >
                          <span className="font-black text-[11px] uppercase tracking-widest">{opt.label}</span>
                          <span className="text-[9px] font-bold opacity-60 uppercase">{opt.desc}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {(mode === "edit" || mode === "ghost" || mode === "ai_background") && (
                <div className="max-w-2xl mx-auto space-y-8 py-10 animate-in fade-in slide-in-from-bottom-5 duration-700">
                  <div className="text-center space-y-2">
                    <h4 className="text-xs font-black uppercase tracking-[8px] text-slate-300">Inteligencia Artificial</h4>
                    <p className="text-sm font-bold text-slate-400">Refine o cenário com instruções detalhadas</p>
                  </div>
                  <Textarea
                    value={mode === "ghost" ? ghostPrompt : prompt}
                    onChange={(e) => mode === "ghost" ? setGhostPrompt(e.target.value) : setPrompt(e.target.value)}
                    placeholder={mode === "ai_background" ? "Ex: Em uma mesa de carvalho com luz suave de janela..." : "Descreva ajustes especiais para a IA..."}
                    className="bg-white border-4 border-slate-100/50 h-52 rounded-[3.5rem] text-center p-12 text-xl focus-within:border-blue-400 shadow-2xl shadow-slate-100 font-bold placeholder:text-slate-200 transition-all outline-none"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 3: RESULT */}
        {activeStep === 3 && (
          <div className="max-w-xl mx-auto space-y-8 animate-in zoom-in-95 duration-700">
            <div className="bg-white p-6 rounded-[3rem] shadow-[0_40px_80px_-15px_rgba(15,24,44,0.15)] border-b-[12px] border-slate-100 relative group">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="relative aspect-square overflow-hidden rounded-[2.5rem] bg-slate-50 border border-slate-100/50">
                  <img src={originalImage || ''} className="w-full h-full object-contain" alt="Original" />
                  <div className="absolute top-4 left-4 bg-black/40 backdrop-blur-md px-4 py-1.5 rounded-full text-[10px] font-black text-white uppercase tracking-widest border border-white/20">ANTES</div>
                </div>

                <div className="relative aspect-square overflow-hidden rounded-[2.5rem] bg-white border border-slate-50 ring-8 ring-blue-50/50">
                  {loading && (
                    <div className="absolute inset-0 bg-white/70 backdrop-blur-md z-20 flex flex-col items-center justify-center">
                      <Loader2 className="w-12 h-12 animate-spin text-blue-600 mb-4" />
                    </div>
                  )}
                  <img src={processedImage || ''} className="w-full h-full object-contain" alt="Resultado Final" />
                  <div className="absolute top-4 left-4 bg-blue-600/60 backdrop-blur-md px-4 py-1.5 rounded-full text-[10px] font-black text-white uppercase tracking-widest border border-white/20">DEPOIS</div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-8 px-2">
                <Button
                  variant="outline"
                  className="h-14 rounded-2xl border-2 border-slate-50 font-black uppercase text-[10px] tracking-[3px] hover:bg-slate-50"
                  onClick={() => {
                    const l = document.createElement('a'); l.href = processedImage!; l.download = 'MM_Estudio_Pro_Ready.png'; l.click();
                  }}
                >
                  Download
                </Button>
                <Button
                  onClick={async () => {
                    try {
                      setLoading(true);
                      await fetch(`${ENGINE_URL.replace('/studio-processor', '/canva/export')}`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json", 'ngrok-skip-browser-warning': 'true' },
                        body: JSON.stringify({ imageBase64: processedImage, filename: `EstudioPro_${Date.now()}.png` })
                      });
                      toast({ title: "Sucesso!", description: "Arquivo enviado ao Canva." });
                    } catch (e) { toast({ title: "Erro no sincronismo.", variant: "destructive" }); }
                    finally { setLoading(false); }
                  }}
                  disabled={loading}
                  className="h-14 rounded-2xl bg-[#8b5cf6] text-white font-black uppercase text-[10px] tracking-[3px] shadow-xl shadow-purple-200 overflow-hidden relative group"
                >
                  Sincronizar Canva
                </Button>
              </div>
            </div>

            <div className="flex justify-center">
              <Button
                variant="ghost"
                onClick={() => { setProcessedImage(null); setOriginalImage(null); setActiveStep(1); }}
                className="text-slate-400 font-black uppercase text-[10px] tracking-[6px]"
              >
                <RefreshCw className="w-5 h-5 mr-2" /> RECOMEÇAR
              </Button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
