import React, { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Sparkles, Wand2, Upload, RemoveFormatting, Send, ChevronRight, Check, Image as ImageIcon, Camera, Ghost, UserPlus, X, RefreshCw, Copy, ChevronDown, EyeOff, Eye, LayoutTemplate, Shirt } from "lucide-react";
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
  const [openExampleIndex, setOpenExampleIndex] = useState<number | null>(null);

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
      icon: Shirt,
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
      icon: Eye,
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
      icon: EyeOff,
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
      icon: LayoutTemplate,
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
      icon: RemoveFormatting,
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

  const editPromptExamples = [
    { title: "Outro ângulo", prompt: "Create a new photograph of this exact same scene or setting with creative variations. Change the camera angle and viewpoint (e.g., frontal to 3/4 view or side view, high to low angle, wide to tight), adjust composition and framing, and optionally vary the lighting or time of day (morning, golden hour, blue hour, overcast, or dramatic shadows). Try creative approaches such as closer details, wider establishing shots, or alternative focal points. Keep the exact same physical location and environment so it remains clearly recognizable, with the same main subjects, key elements, style, and overall mood. If there's a person, change their pose, position, or activity. If there's a product, show it from a different angle or in different use. The result should feel like a fresh, creative variation taken in the same location during the same shoot, offering a distinctly different perspective while maintaining scene continuity." },
    { title: "Apresentação do Produto", prompt: "Make it a professional lifestyle photoshoot with the provided object or subject as the focus of the scene. Ensure the image highlights what is unique about the object, with the goal of advertising it and showing how it impacts everyday life. The lighting should be perfectly set to create a natural and elegant atmosphere. The image should feature excellent composition and a refined mood, achieving the look of high-end lifestyle photography. Integrate a human presence or a subtle interaction with the object to enhance authenticity and visual appeal." }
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
        options['ghostMannequin.size'] = 'SQUARE_HD';
        options['removeBackground'] = false;
        options['shadow.mode'] = "ai.soft";
      } else if (mode === "edit") {
        options['editWithAI.mode'] = 'ai.auto';
        options['editWithAI.prompt'] = prompt || 'refine';
        options['editWithAI.seed'] = 117879368;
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
          <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in slide-in-from-top-4 duration-700">
            {/* Botão de Voltar */}
            <Button
              variant="ghost"
              onClick={() => { setActiveStep(1); setOriginalImage(null); setBgType(null); }}
              className="flex items-center gap-2 text-slate-400 font-black uppercase text-[10px] tracking-widest hover:text-[#0F182C] group"
            >
              <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-all">←</div>
              Voltar para Opções
            </Button>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_450px] gap-8 items-start">
              {/* LADO ESQUERDO: PREVIEW DA FOTO */}
              <div className="space-y-6 sticky top-24">
                <div className="bg-white p-6 rounded-[3rem] shadow-[0_40px_80px_-15px_rgba(15,24,44,0.1)] border border-slate-50 relative overflow-hidden group">
                  <div className="relative aspect-square w-full bg-slate-50 rounded-[2.5rem] overflow-hidden border border-slate-100/50">
                    {!originalImage ? (
                      <div
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full h-full flex flex-col items-center justify-center cursor-pointer hover:bg-white transition-colors group"
                      >
                        <div className="p-6 bg-slate-100 rounded-full group-hover:bg-[#0F182C] group-hover:scale-110 transition-all duration-500 shadow-sm">
                          <Upload className="w-10 h-10 text-slate-400 group-hover:text-white" />
                        </div>
                        <h3 className="text-sm font-black text-[#0F182C] mt-6 tracking-tight uppercase">Upload da Foto</h3>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Arraste ou clique para selecionar</p>
                        <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*" />
                      </div>
                    ) : (
                      <>
                        <img src={originalImage} className="w-full h-full object-contain" alt="Preview Original" />
                        <button
                          onClick={() => { setOriginalImage(null); setBgType(null); }}
                          className="absolute top-6 right-6 w-10 h-10 bg-white/90 backdrop-blur-md text-red-500 rounded-2xl shadow-xl flex items-center justify-center hover:bg-red-500 hover:text-white transition-all active:scale-90 outline-none"
                        >
                          <X className="w-5 h-5" />
                        </button>
                        <div className="absolute inset-x-0 bottom-6 text-center">
                          <span className="bg-black/40 backdrop-blur-md text-[8px] font-black text-white px-4 py-1.5 rounded-full uppercase tracking-[3px] border border-white/20">Foto Atual</span>
                        </div>
                      </>
                    )}
                  </div>

                  {originalImage && (
                    <Button
                      onClick={handleGenerate}
                      disabled={loading}
                      className={cn(
                        "w-full h-16 mt-8 rounded-2xl text-white font-black uppercase tracking-[3px] shadow-xl active:scale-95 transition-all group relative overflow-hidden",
                        loading ? "bg-slate-800" : "bg-[#0F182C] hover:bg-blue-600 hover:shadow-blue-200"
                      )}
                    >
                      {loading ? (
                        <div className="flex items-center gap-3">
                          <Loader2 className="w-5 h-5 animate-spin" />
                          <span>PROCESSANDO...</span>
                        </div>
                      ) : (
                        <>
                          <Sparkles className="w-5 h-5 mr-3" />
                          <span>INICIAR PRODUÇÃO</span>
                        </>
                      )}
                    </Button>
                  )}
                </div>

                <div className="px-8 text-center lg:text-left">
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-[2px] leading-relaxed">
                    Sua foto será enviada para o nosso núcleo de IA para processamento profissional.
                    Mantenha as configurações originais para melhores resultados.
                  </p>
                </div>
              </div>

              {/* LADO DIREITO: CONFIGURADOR */}
              <div className="space-y-6">
                <div className="bg-white rounded-[3rem] p-8 lg:p-10 shadow-[0_40px_80px_-15px_rgba(15,24,44,0.1)] border border-slate-50 space-y-10 min-h-[500px]">
                  <header>
                    <h2 className="text-[10px] font-black uppercase tracking-[6px] text-blue-600 mb-2">Setup Profissional</h2>
                    <h3 className="text-xl font-bold text-[#0F182C] flex items-center gap-3">
                      Estúdio de Estilo
                      <div className="px-2 py-1 bg-[#0F182C] rounded-md text-[8px] font-black text-white uppercase tracking-widest leading-none">{mode}</div>
                    </h3>
                  </header>

                  <div className="space-y-10">
                    {mode === "virtual" && (
                      <div className="space-y-8 animate-in fade-in duration-500">
                        <section className="space-y-4">
                          <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">1. Escolha o Modelo</label>
                          <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide -mx-2 px-2 snap-x">
                            {allModels.map(m => (
                              <div
                                key={m.id}
                                onClick={() => setVirtualModel({ ...virtualModel, model: m.id })}
                                className={cn(
                                  "flex-shrink-0 w-24 h-36 rounded-2xl overflow-hidden cursor-pointer snap-start border-2 transition-all relative block group/card shadow-sm",
                                  virtualModel.model === m.id ? "border-blue-600 ring-4 ring-blue-50" : "border-white opacity-40 hover:opacity-100 grayscale hover:grayscale-0"
                                )}
                              >
                                <img src={m.img} className="w-full h-full object-cover" />
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 p-2 text-center">
                                  <span className="text-white text-[8px] font-black uppercase">{m.label}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>

                        <section className="space-y-4">
                          <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">2. Poses & Estilo</label>
                          <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide -mx-2 px-2 snap-x">
                            {allPoses.map(p => (
                              <div
                                key={p.id}
                                onClick={() => setVirtualModel({ ...virtualModel, pose: p.id })}
                                className={cn(
                                  "flex-shrink-0 w-20 h-20 rounded-2xl overflow-hidden cursor-pointer snap-start border-2 transition-all relative group shadow-sm",
                                  virtualModel.pose === p.id ? "border-blue-600 ring-4 ring-blue-50" : "border-white opacity-40 hover:opacity-100"
                                )}
                              >
                                <img src={p.img} className="w-full h-full object-cover" />
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 p-2 text-center">
                                  <span className="text-white text-[8px] font-black uppercase tracking-tighter">{p.label}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>

                        <section className="space-y-4">
                          <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">3. Ambiente & Cenário</label>
                          <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide -mx-2 px-2 snap-x">
                            {allScenes.map(c => (
                              <div
                                key={c.id}
                                onClick={() => setVirtualModel({ ...virtualModel, scene: c.id })}
                                className={cn(
                                  "flex-shrink-0 w-40 h-24 rounded-2xl overflow-hidden cursor-pointer snap-start border-2 transition-all relative group shadow-sm",
                                  virtualModel.scene === c.id ? "border-blue-600 ring-4 ring-blue-50" : "border-white opacity-40 hover:opacity-100"
                                )}
                              >
                                <img src={c.img} className="w-full h-full object-cover" />
                                <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent" />
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 p-2 text-center">
                                  <span className="text-white text-[9px] font-black uppercase tracking-widest">{c.label}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      </div>
                    )}

                    {mode === "beautify" && (
                      <div className="space-y-6 animate-in fade-in duration-500">
                        <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Inteligência de Cor</label>
                        <div className="grid grid-cols-1 gap-4">
                          {[
                            { id: "ai.auto", label: "RECURSO AUTOMÁTICO", desc: "A IA identifica seu produto" },
                            { id: "ai.food", label: "PRODUÇÃO GASTRONÔMICA", desc: "Foco em alimentos e texturas" },
                            { id: "ai.car", label: "AUTOMOTIVO PREMIUM", desc: "Foco em carrocerias e brilho" }
                          ].map(opt => (
                            <div
                              key={opt.id}
                              onClick={() => setBeautifyMode(opt.id as any)}
                              className={cn(
                                "p-6 rounded-2xl border-2 cursor-pointer transition-all flex flex-col gap-1 relative overflow-hidden group/opt",
                                beautifyMode === opt.id ? "border-blue-600 bg-blue-50 shadow-sm" : "border-slate-50 bg-white hover:border-slate-200"
                              )}
                            >
                              <span className={cn("font-black text-[11px] tracking-widest", beautifyMode === opt.id ? "text-blue-600" : "text-slate-500 group-hover/opt:text-[#0F182C]")}>{opt.label}</span>
                              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter opacity-70">{opt.desc}</span>
                              {beautifyMode === opt.id && <div className="absolute top-4 right-4 w-2 h-2 bg-blue-600 rounded-full animate-pulse" />}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {mode === "static_background" && (
                      <div className="space-y-10 animate-in fade-in duration-500">
                        <section className="space-y-6">
                          <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Tipo do Fundo</label>
                          <div className="grid grid-cols-2 gap-4">
                            <div
                              onClick={() => setBgType("color")}
                              className={cn(
                                "group cursor-pointer p-6 rounded-[2rem] border-2 transition-all flex flex-col items-center gap-4 text-center",
                                bgType === "color" ? "border-blue-600 bg-blue-50 shadow-md" : "border-slate-50 hover:border-slate-200 bg-white"
                              )}
                            >
                              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-red-400 via-emerald-400 to-amber-400 shadow-inner group-hover:scale-110 transition-transform" />
                              <span className={cn("text-[9px] font-black uppercase tracking-[2px]", bgType === "color" ? "text-blue-600" : "text-slate-600")}>Cor Sólida</span>
                            </div>

                            <div
                              onClick={() => setBgType("image")}
                              className={cn(
                                "group cursor-pointer p-6 rounded-[2rem] border-2 transition-all flex flex-col items-center gap-4 text-center",
                                bgType === "image" ? "border-blue-600 bg-blue-50 shadow-md" : "border-slate-50 hover:border-slate-200 bg-white"
                              )}
                            >
                              <div className={cn("w-10 h-10 rounded-2xl flex items-center justify-center group-hover:scale-110 transition-transform", bgType === "image" ? "bg-blue-600" : "bg-slate-100")}>
                                <ImageIcon className={cn("w-5 h-5", bgType === "image" ? "text-white" : "text-slate-300")} />
                              </div>
                              <span className={cn("text-[9px] font-black uppercase tracking-[2px]", bgType === "image" ? "text-blue-600" : "text-slate-600")}>Customizada</span>
                            </div>
                          </div>
                        </section>

                        {bgType === "color" && (
                          <section className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
                            <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Selecione a Paleta</label>
                            <div className="flex flex-wrap gap-2.5">
                              {["#FFFFFF", "#F8F9FA", "#F0F0F0", "#E0E0E0", "#999999", "#333333", "#0F182C", "#FF4F58", "#00C389", "#1E90FF", "#FFB100", "#FF00FF"].map(color => (
                                <button
                                  key={color}
                                  onClick={() => setBackgroundColor(color)}
                                  className={cn(
                                    "w-9 h-9 rounded-xl border-2 transition-all hover:scale-110",
                                    backgroundColor === color ? "border-blue-600 scale-110 shadow-lg ring-2 ring-blue-50" : "border-white shadow-sm"
                                  )}
                                  style={{ backgroundColor: color }}
                                />
                              ))}
                              <div className="relative">
                                <input
                                  type="color"
                                  value={backgroundColor}
                                  onChange={(e) => setBackgroundColor(e.target.value)}
                                  className="w-9 h-9 rounded-xl opacity-0 absolute inset-0 cursor-pointer z-10"
                                />
                                <div className="w-9 h-9 rounded-xl border-2 border-slate-100 flex items-center justify-center bg-gradient-to-br from-red-400 via-green-400 to-blue-400">
                                  <Sparkles className="w-4 h-4 text-white mix-blend-overlay" />
                                </div>
                              </div>
                            </div>
                          </section>
                        )}

                        {bgType === "image" && (
                          <section className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
                            <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Upload do Cenário</label>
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
                                "w-full h-32 border-4 border-dashed rounded-[2rem] flex flex-col items-center justify-center cursor-pointer transition-all overflow-hidden relative group/bg",
                                backgroundImage ? "border-blue-600 bg-blue-50/20" : "border-slate-50 bg-slate-50/30"
                              )}
                            >
                              {backgroundImage ? (
                                <>
                                  <img src={backgroundImage} className="w-full h-full object-cover" />
                                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover/bg:opacity-100 transition-opacity flex items-center justify-center">
                                    <span className="text-white text-[8px] font-black uppercase tracking-widest">Alterar Cenário</span>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <Upload className="w-5 h-5 text-slate-300 mb-2" />
                                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Selecionar Foto</span>
                                </>
                              )}
                            </div>
                          </section>
                        )}

                        <section className="bg-blue-50/50 p-6 rounded-[2rem] border border-blue-100/50 flex items-start gap-4 shadow-sm">
                          <Check className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                          <div className="space-y-1 text-left">
                            <p className="text-[10px] font-black uppercase tracking-[2px] text-blue-600">Sombra Realista Integrada</p>
                            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter leading-snug">
                              Motor <span className="text-blue-600 font-black">ai.soft</span> ativado para profundidade.
                            </p>
                          </div>
                        </section>
                      </div>
                    )}

                    {mode === "text_removal" && (
                      <div className="space-y-6 animate-in fade-in duration-500">
                        <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Tipo de Texto para Remover</label>
                        <div className="grid grid-cols-1 gap-4">
                          {[
                            { id: "ai.artificial", label: "CONTEÚDO DIGITAL", desc: "Marcas d'água e logotipos" },
                            { id: "ai.natural", label: "ELEMENTOS REAIS", desc: "Placas e letreiros físicos" },
                            { id: "ai.all", label: "LIMPEZA COMPLETA", desc: "Remove todos os textos" }
                          ].map(opt => (
                            <div
                              key={opt.id}
                              onClick={() => setTextRemovalMode(opt.id as any)}
                              className={cn(
                                "p-6 rounded-2xl border-2 cursor-pointer transition-all flex flex-col gap-1 relative overflow-hidden group/opt",
                                textRemovalMode === opt.id ? "border-blue-600 bg-blue-50 shadow-sm" : "border-slate-50 bg-white hover:border-slate-200"
                              )}
                            >
                              <span className={cn("font-black text-[11px] tracking-widest", textRemovalMode === opt.id ? "text-blue-600" : "text-slate-500 group-hover/opt:text-[#0F182C]")}>{opt.label}</span>
                              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter opacity-70">{opt.desc}</span>
                              {textRemovalMode === opt.id && <div className="absolute top-4 right-4 w-2 h-2 bg-blue-600 rounded-full animate-pulse" />}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {(mode === "edit" || mode === "ghost" || mode === "ai_background") && (
                      <div className="space-y-6 animate-in fade-in duration-500">
                        <div className="flex flex-col items-center text-center gap-2">
                          <label className="text-[10px] font-black uppercase tracking-[4px] text-slate-400">Instruções para o Estúdio IA</label>
                          <p className="text-[9px] font-bold text-slate-300 uppercase tracking-tighter">Descreva detalhes do cenário ou iluminação</p>
                        </div>
                        <Textarea
                          value={mode === "ghost" ? ghostPrompt : prompt}
                          onChange={(e) => mode === "ghost" ? setGhostPrompt(e.target.value) : setPrompt(e.target.value)}
                          placeholder={mode === "ai_background" ? "Ex: em uma mesa de café com luz matinal..." : "Instruções específicas para a IA..."}
                          className="min-h-32 rounded-[2rem] border-slate-100 bg-slate-50/50 p-6 text-center text-sm font-bold placeholder:text-slate-200 focus-visible:ring-blue-600/20 transition-all resize-none"
                        />

                        {mode === "edit" && (
                          <div className="space-y-3 pt-4">
                            <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400 block text-center mb-2">Exemplos de Referência</label>
                            {editPromptExamples.map((ex, i) => (
                              <div key={i} className="bg-slate-50 border border-slate-100/50 rounded-2xl overflow-hidden transition-all">
                                <button
                                  onClick={() => setOpenExampleIndex(openExampleIndex === i ? null : i)}
                                  className="w-full px-5 py-4 flex items-center justify-between hover:bg-slate-100/50 transition-colors"
                                >
                                  <span className="text-[11px] font-black text-slate-700 uppercase tracking-tight">{ex.title}</span>
                                  <ChevronDown className={cn("w-4 h-4 text-slate-400 transition-transform", openExampleIndex === i && "rotate-180")} />
                                </button>
                                {openExampleIndex === i && (
                                  <div className="px-5 pb-5 animate-in fade-in slide-in-from-top-2 duration-300">
                                    <div className="bg-white p-4 rounded-xl border border-slate-100 relative group/prompt">
                                      <p className="text-[10px] font-medium text-slate-500 leading-relaxed text-left pr-8">
                                        {ex.prompt}
                                      </p>
                                      <button
                                        onClick={() => {
                                          navigator.clipboard.writeText(ex.prompt);
                                          toast({ title: "Copiado!", description: "Prompt pronto para colar." });
                                        }}
                                        className="absolute top-3 right-3 p-1.5 bg-slate-50 text-blue-600 rounded-lg opacity-0 group-hover/prompt:opacity-100 transition-opacity hover:bg-[#0F182C] hover:text-white"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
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
