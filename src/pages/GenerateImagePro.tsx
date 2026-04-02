import React, { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Sparkles, Upload, Eraser, Send, ChevronRight, Check, Image as ImageIcon, Camera, Ghost, UserPlus, X, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

const ENGINE_URL = 'http://localhost:3000/api/ia/studio-processor';

type Mode = "edit" | "remove_bg" | "ghost" | "virtual" | "flat";

export default function GenerateImagePro() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  
  const [mode, setMode] = useState<Mode>("edit");
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  
  const [prompt, setPrompt] = useState("");
  const [virtualModel, setVirtualModel] = useState({ pose: "random", scene: "random", model: "avery" });
  const [ghostPrompt, setGhostPrompt] = useState("");
  const [removeBg, setRemoveBg] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- FERRAMENTAS ---
  const aiTools = [
    { id: "edit", label: "Editar com IA", icon: Sparkles, desc: "Refine fotos reais", bg: "/antesxdepois/antesxdepois-editar-com-ia.jpg" },
    { id: "ghost", label: "Manequim Fantasma", icon: Ghost, desc: "Efeito 3D para roupas", bg: "/antesxdepois/antesxdepois-manequin-fantasma.jpg" },
    { id: "virtual", label: "Modelo Virtual", icon: UserPlus, desc: "Vestir em modelos humanos", bg: "/antesxdepois/antesxdepois-modelo-virtual.jpg" },
    { id: "flat", label: "Vista de Cima", icon: Camera, desc: "Estilo Flat Lay estúdio", bg: "/antesxdepois/antesxdepois-vista-de-cima.jpg" },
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
      reader.onloadend = () => setOriginalImage(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleGenerate = async () => {
    if (!originalImage) return toast({ title: "Ops!", description: "Imagem ausente." });
    
    try {
      setLoading(true);
      const options: any = {
        removeBackground: removeBg,
        outputSize: "1024x1024",
        padding: "0",
        scaling: "fit",
        horizontalAlignment: "center",
        verticalAlignment: "center"
      };

      const getRandom = (arr: any[]) => {
          const items = arr.filter(i => i.id !== 'random');
          return items[Math.floor(Math.random() * items.length)].id;
      };

      // REPRODUZINDO O FETCH EXATO DO HTML
      if (mode === "virtual") {
        options['virtualModel.mode'] = 'ai.auto';
        options['virtualModel.model.preset.name'] = virtualModel.model === 'random' ? getRandom(allModels) : virtualModel.model;
        options['virtualModel.scene.preset.name'] = virtualModel.scene === 'random' ? getRandom(allScenes) : virtualModel.scene;
        options['virtualModel.pose'] = virtualModel.pose === 'random' ? getRandom(allPoses) : virtualModel.pose;
        options['removeBackground'] = false;
        options['shadow.mode'] = 'ai.soft';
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
    <div className="container mx-auto p-4 md:p-8 max-w-7xl animate-in fade-in duration-500 mt-10">
      
      {/* HEADER */}
      <div className="flex flex-col md:flex-row justify-between items-start mb-10 gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-black tracking-tight text-[#0F182C] flex items-center gap-2">
            <Sparkles className="text-blue-600 w-8 h-8" />
            Estúdio Pro <span className="bg-blue-600 text-white text-[9px] px-1.5 py-0.5 rounded-sm uppercase tracking-widest font-black italic">Engine V2</span>
          </h1>
          <p className="text-slate-400 text-sm font-bold uppercase tracking-widest">Transformação Visual Pro</p>
        </div>
        
        <div className="flex items-center gap-2 bg-slate-50 p-1.5 rounded-full border border-slate-100">
           {[1, 2, 3].map((s) => (
             <div key={s} className={cn(
                "w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs transition-all",
                activeStep === s ? "bg-[#0F182C] text-white shadow-xl scale-110" : 
                activeStep > s ? "bg-green-500 text-white" : "bg-white text-slate-300 border border-slate-100"
             )}>
                {activeStep > s ? <Check className="w-5 h-5" /> : s}
             </div>
           ))}
        </div>
      </div>

      {/* STEP 1: MODES */}
      {activeStep === 1 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
           {aiTools.map((tool) => (
             <div 
               key={tool.id}
               onClick={() => { setMode(tool.id as any); setActiveStep(2); }}
               className="group cursor-pointer bg-white border border-slate-100 rounded-[3rem] overflow-hidden hover:border-[#0F182C] hover:ring-[12px] hover:ring-slate-50 transition-all shadow-sm"
             >
                <div className="h-64 relative border-b border-slate-50">
                    <img src={tool.bg} alt={tool.label} className="w-full h-full object-cover transition-all duration-700 hover:scale-110" />
                    <div className="absolute top-4 left-4 bg-white/90 px-3 py-1.5 rounded-full flex items-center gap-2 shadow-xl border border-white/20">
                        <tool.icon className="w-5 h-5 text-blue-600" />
                        <span className="text-[10px] font-black uppercase tracking-tighter text-slate-800">{tool.label}</span>
                    </div>
                </div>
                <div className="p-8 space-y-2">
                    <h3 className="font-black text-[#0F182C] text-2xl group-hover:text-blue-600 transition-colors uppercase tracking-tighter">{tool.label}</h3>
                    <p className="text-slate-400 text-xs font-bold leading-relaxed">{tool.desc}</p>
                </div>
             </div>
           ))}
        </div>
      )}

      {/* STEP 2: SETUP */}
      {activeStep === 2 && (
        <div className="space-y-12 animate-in fade-in duration-700">
           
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
                                    onClick={() => setVirtualModel({...virtualModel, model: m.id})}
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
                                    onClick={() => setVirtualModel({...virtualModel, pose: p.id})}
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
                                    onClick={() => setVirtualModel({...virtualModel, scene: c.id})}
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

           {(mode === "edit" || mode === "ghost") && (
                <div className="max-w-2xl mx-auto space-y-6">
                     <h4 className="text-xs font-black uppercase tracking-[4px] text-slate-400 text-center">Refinamento Customizado</h4>
                     <Textarea 
                        value={mode === "edit" ? prompt : ghostPrompt}
                        onChange={(e) => mode === "edit" ? setPrompt(e.target.value) : setGhostPrompt(e.target.value)}
                        placeholder="Dê detalhes especiais..."
                        className="bg-white border-2 border-slate-100 h-40 rounded-[3rem] text-center p-8 text-xl focus-within:border-blue-500 shadow-lg shadow-slate-100 font-bold"
                     />
                </div>
           )}

           {/* UPLOAD & START */}
           <div className="flex flex-col items-center gap-6 pt-6">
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
        </div>
      )}

       {/* STEP 3: RESULT */}
      {activeStep === 3 && (
        <div className="max-w-xl mx-auto space-y-8 animate-in zoom-in-95 duration-700">
           <div className="bg-white p-6 rounded-[3rem] shadow-[0_40px_80px_-15px_rgba(15,24,44,0.15)] border-b-[12px] border-slate-100 relative group">
              <div className="aspect-square relative overflow-hidden rounded-[2.5rem] bg-white border border-slate-50">
                  {loading && (
                      <div className="absolute inset-0 bg-white/70 backdrop-blur-md z-20 flex flex-col items-center justify-center">
                          <Loader2 className="w-12 h-12 animate-spin text-blue-600 mb-4" />
                      </div>
                  )}
                  <img src={processedImage || ''} className="w-full h-full object-contain" alt="Resultado Final" />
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
  );
}
