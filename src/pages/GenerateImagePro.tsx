import React, { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Sparkles, Wand2, Upload, Eraser, Send, ChevronRight, Check, Image as ImageIcon, Camera, Ghost, UserPlus, X, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/dialog";

const ENGINE_URL = 'http://localhost:3000/api/ia/studio-processor';

type Mode = "edit" | "ghost" | "virtual" | "flat" | "remove_bg" | "ai_background" | "beautify";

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
        { before: "/antesxdepois/antesxdepois-embelezar-comida-antes.jpg", after: "/antesxdepois/antesxdepois-embelezar-comida-depois.jpg" },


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

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const imgUrl = event.target?.result as string;
        setOriginalImage(imgUrl);

        const img = new Image();
        img.onload = () => {
          setDimensions({ w: img.width, h: img.height });
          setActiveStep(2);
        };
        img.src = imgUrl;
      };
      reader.readAsDataURL(file);
    }
  };

  const handleGenerate = async () => {
    if (!originalImage) return toast({ title: "Ops!", description: "Imagem ausente." });

    try {
      setLoading(true);

      const options: any = {
        removeBackground: mode === "remove_bg" || mode === "ai_background",
        padding: "0",
        scaling: "fit",
        horizontalAlignment: "center",
        verticalAlignment: "center",
        referenceBox: "originalImage"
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
        if (dimensions) {
          const ratio = dimensions.h / dimensions.w;
          if (ratio > 1.5) options['virtualModel.size'] = 'PORTRAIT_HD_16_9';
          else if (ratio > 1.1) options['virtualModel.size'] = 'PORTRAIT_HD_4_3';
          else options['virtualModel.size'] = 'SQUARE_HD';
        } else {
          options['virtualModel.size'] = 'SQUARE_HD';
        }

        options['removeBackground'] = false;
      } else if (mode === "ghost") {
        options['ghostMannequin.mode'] = 'ai.auto';
        if (ghostPrompt) options['ghostMannequin.prompt'] = ghostPrompt;
        options['removeBackground'] = false;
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
      } else if (mode === "beautify") {
        options['beautify.mode'] = beautifyMode;
        options['beautify.seed'] = 117879368;
        options['removeBackground'] = false;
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
      toast({ title: "Produção Interrompida", description: "Verifique os parâmetros ou a imagem enviada.", variant: "destructive" });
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

        {/* STEP 2: SETUP */}
        {activeStep === 2 && (
          <div className="space-y-8 animate-in fade-in duration-700">
            <Button
              variant="ghost"
              onClick={() => { setActiveStep(1); setOriginalImage(null); }}
              className="flex items-center gap-2 text-slate-400 font-black uppercase text-[10px] tracking-widest hover:text-[#0F182C]"
            >
              ← Voltar para Opções
            </Button>

            {/* UPLOAD & PREVIEW NO TOPO */}
            <div className="flex flex-col items-center gap-6 pt-2">
              {!originalImage ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full max-w-lg h-[180px] border-4 border-dashed border-slate-200 bg-white rounded-[3rem] flex flex-col items-center justify-center cursor-pointer hover:bg-white hover:border-blue-500 hover:shadow-2xl transition-all group overflow-hidden relative"
                >
                  <div className="p-4 bg-slate-50 rounded-full group-hover:bg-[#0F182C] group-hover:scale-110 transition-all duration-500">
                    <Upload className="w-8 h-8 text-slate-300 group-hover:text-white" />
                  </div>
                  <h3 className="text-xl font-black text-[#0F182C] mt-4 tracking-tighter">SOLTE SUA FOTO AQUI</h3>
                  <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*" />
                </div>
              ) : (
                <div className="w-full max-w-lg flex flex-col items-center gap-6">
                  <div className="relative aspect-square w-full max-w-[400px] bg-white rounded-[3rem] shadow-xl p-4 border border-slate-100 overflow-hidden text-center">
                    <img src={originalImage} className="w-full h-full object-contain rounded-[2rem]" />
                    <button onClick={() => setOriginalImage(null)} className="absolute top-6 right-6 w-10 h-10 bg-white text-red-500 rounded-full shadow-lg flex items-center justify-center hover:scale-110 active:scale-90 transition-all">
                      <X className="w-6 h-6" />
                    </button>
                  </div>
                  <Button
                    onClick={handleGenerate}
                    disabled={loading}
                    className="h-16 w-64 rounded-full bg-[#0F182C] text-white text-lg font-black uppercase tracking-[4px] shadow-2xl shadow-blue-900/30 active:scale-95 transition-all group relative overflow-hidden"
                  >
                    {loading ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : (
                      "INICIAR PRODUÇÃO"
                    )}
                  </Button>
                </div>
              )}
            </div>

            {/* CONFIGURAÇÕES E PROMPT EMBAIXO */}
            {mode === "virtual" && (
              <div className="space-y-12">
                <section className="space-y-4">
                  <header className="flex justify-between items-end border-b-2 border-slate-50 pb-2">
                    <h4 className="text-xs font-black uppercase tracking-[3px] text-[#0F182C]">1. Escolha o Modelo Principal</h4>
                  </header>
                  <div className="flex gap-4 overflow-x-auto pb-4 snap-x pr-10">
                    {allModels.map(m => (
                      <div
                        key={m.id}
                        onClick={() => setVirtualModel({ ...virtualModel, model: m.id })}
                        className={cn(
                          "flex-shrink-0 w-36 h-52 rounded-[2.5rem] overflow-hidden cursor-pointer snap-start border-4 transition-all relative block group",
                          virtualModel.model === m.id ? "border-blue-600 shadow-2xl scale-105" : "border-white opacity-40 hover:opacity-100 shadow-md"
                        )}
                      >
                        <img src={m.img} className="w-full h-full object-cover grayscale-[0.2] group-hover:grayscale-0" />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 p-4">
                          <span className="text-white text-[10px] font-black block text-center uppercase tracking-widest">{m.label}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="space-y-4">
                  <header className="flex justify-between items-end border-b-2 border-slate-50 pb-2">
                    <h4 className="text-xs font-black uppercase tracking-[3px] text-[#0F182C]">2. Estilo de Pose</h4>
                  </header>
                  <div className="flex gap-4 overflow-x-auto pb-4 snap-x pr-10">
                    {allPoses.map(p => (
                      <div
                        key={p.id}
                        onClick={() => setVirtualModel({ ...virtualModel, pose: p.id })}
                        className={cn(
                          "flex-shrink-0 w-36 h-36 rounded-[2.5rem] overflow-hidden cursor-pointer snap-start border-4 transition-all relative group",
                          virtualModel.pose === p.id ? "border-blue-600 shadow-2xl scale-105" : "border-white opacity-40 hover:opacity-100 shadow-md"
                        )}
                      >
                        <img src={p.img} className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent" />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 p-3">
                          <span className="text-white text-[9px] font-black block text-center uppercase">{p.label}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="space-y-4">
                  <header className="flex justify-between items-end border-b-2 border-slate-50 pb-2">
                    <h4 className="text-xs font-black uppercase tracking-[3px] text-[#0F182C]">3. Ambiente & Cenário</h4>
                  </header>
                  <div className="flex gap-4 overflow-x-auto pb-4 snap-x pr-10">
                    {allScenes.map(c => (
                      <div
                        key={c.id}
                        onClick={() => setVirtualModel({ ...virtualModel, scene: c.id })}
                        className={cn(
                          "flex-shrink-0 w-64 h-36 rounded-[2.5rem] overflow-hidden cursor-pointer snap-start border-4 transition-all relative group",
                          virtualModel.scene === c.id ? "border-blue-600 shadow-2xl scale-105" : "border-white opacity-40 hover:opacity-100 shadow-md"
                        )}
                      >
                        <img src={c.img} className="w-full h-full object-cover grayscale-[0.3] group-hover:grayscale-0" />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 p-4">
                          <span className="text-white text-[10px] font-black block text-center uppercase tracking-[4px]">{c.label}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {mode === "beautify" && (
              <div className="space-y-8 max-w-2xl mx-auto">
                <section className="space-y-4">
                  <header className="flex justify-between items-end border-b-2 border-slate-50 pb-2">
                    <h4 className="text-xs font-black uppercase tracking-[3px] text-[#0F182C]">Objetivo do Embelezamento</h4>
                  </header>
                  <div className="grid grid-cols-3 gap-4">
                    {[
                      { id: "ai.auto", label: "Automático" },
                      { id: "ai.food", label: "Alimentos" },
                      { id: "ai.car", label: "Veículos" }
                    ].map(opt => (
                      <div
                        key={opt.id}
                        onClick={() => setBeautifyMode(opt.id as any)}
                        className={cn(
                          "p-4 rounded-3xl border-4 text-center cursor-pointer transition-all uppercase font-black text-[10px] tracking-widest",
                          beautifyMode === opt.id ? "border-blue-600 bg-blue-50 text-blue-600" : "border-slate-100 bg-white text-slate-400 hover:border-slate-200"
                        )}
                      >
                        {opt.label}
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {(mode === "edit" || mode === "ghost" || mode === "ai_background") && (
              <div className="max-w-2xl mx-auto space-y-6">
                <h4 className="text-xs font-black uppercase tracking-[4px] text-slate-400 text-center">Refinamento Customizado</h4>
                <Textarea
                  value={mode === "edit" || mode === "ai_background" ? prompt : ghostPrompt}
                  onChange={(e) => mode === "edit" || mode === "ai_background" ? setPrompt(e.target.value) : setGhostPrompt(e.target.value)}
                  placeholder={mode === "ai_background" ? "Descreva o cenário perfeito (ex: Cozinha moderna branca)" : "Dê detalhes especiais..."}
                  className="bg-white border-2 border-slate-100 h-40 rounded-[3rem] text-center p-8 text-xl focus-within:border-blue-500 shadow-lg shadow-slate-100 font-bold"
                />
              </div>
            )}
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
