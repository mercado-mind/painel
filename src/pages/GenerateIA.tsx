import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";
import { Loader2, Sparkles, Upload } from "lucide-react";

export default function GenerateIA() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1); // 1: form, 2: generating prompts, 3: generating images
  const [prompts, setPrompts] = useState<string[]>([]);
  const [images, setImages] = useState<any[]>([]);

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    characteristics: "",
  });
  const [imageBase64, setImageBase64] = useState<string | null>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImageBase64(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImageBase64(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
  };

  const handleGenerate = async () => {
    if (!formData.title || !formData.description || !imageBase64) {
      toast({ title: "Erro", description: "Preencha o título, descrição e anexe uma imagem.", variant: "destructive" });
      return;
    }

    try {
      setLoading(true);
      setStep(2);

      // Agente 1: Gera Prompts
      const promptRes = await fetch("http://localhost:3000/api/ia/generate-prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          imageBase64
        })
      });

      if (!promptRes.ok) throw new Error("Falha ao gerar prompts");
      const promptData = await promptRes.json();
      const generatedPrompts = promptData.prompts || [];
      setPrompts(generatedPrompts);

      setStep(3);

      // Agente 2: Gera Imagens
      const imageRes = await fetch("http://localhost:3000/api/ia/generate-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompts: generatedPrompts })
      });

      if (!imageRes.ok) throw new Error("Falha ao gerar imagens");
      const imageData = await imageRes.json();
      setImages(imageData.images || []);
      
    } catch (error: any) {
      console.error(error);
      toast({ title: "Erro na geração", description: error.message, variant: "destructive" });
      setStep(1);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto p-6 max-w-6xl mt-8">
      <div className="flex flex-col items-center justify-center mb-8 text-center space-y-4">
        <Sparkles className="w-12 h-12 text-[#124675]" />
        <h1 className="text-4xl font-bold tracking-tight text-[#0F182C]">Gerador de Imagens IA</h1>
        <p className="text-muted-foreground text-lg max-w-2xl">
          Crie campanhas visuais completas para seus produtos com inteligência artificial baseada nas práticas do Mercado Livre.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="col-span-1 md:col-span-1">
          <CardHeader>
            <CardTitle>Configuração do Produto</CardTitle>
            <CardDescription>Para o Agente preparar os prompts.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Foto de Referência</Label>
              <label 
                onDrop={handleDrop} 
                onDragOver={handleDragOver}
                className="border-2 border-dashed rounded-lg p-4 text-center cursor-pointer hover:bg-slate-50 relative overflow-hidden flex flex-col items-center justify-center min-h-[150px] w-full"
              >
                {imageBase64 ? (
                  <img src={imageBase64} alt="Preview" className="absolute inset-0 w-full h-full object-cover opacity-50" />
                ) : (
                  <Upload className="w-8 h-8 text-slate-400 mb-2 relative z-10" />
                )}
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                <span className="relative z-10 font-medium text-slate-700">
                  {imageBase64 ? "Imagem Carregada. Clique para trocar." : "Clique ou arraste a foto aqui"}
                </span>
              </label>
            </div>

            <div className="space-y-2">
              <Label>Título do Produto</Label>
              <Input placeholder="Ex: Whey Protein Isolado..." value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} />
            </div>

            <div className="space-y-2">
              <Label>Descrição Curta</Label>
              <Textarea placeholder="Para que serve, benefícios reais..." value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} />
            </div>

            <div className="space-y-2">
              <Label>Características (Opcional)</Label>
              <Input placeholder="Ex: Produto Vegano, 900g, sabor Morango" value={formData.characteristics} onChange={(e) => setFormData({ ...formData, characteristics: e.target.value })} />
            </div>

            <Button className="w-full bg-[#124675] hover:bg-[#0F182C] text-white" size="lg" onClick={handleGenerate} disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" /> Gerando...
                </>
              ) : (
                <>
                  <Sparkles className="w-5 h-5 mr-2" /> Iniciar Automação
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        <Card className="col-span-1 md:col-span-2">
          <CardHeader>
            <CardTitle>Resultados</CardTitle>
            <CardDescription>
              {step === 1 && "Aguardando início..."}
              {step === 2 && "Agente 1 operando: Lendo a imagem e criando 6 Prompts Estratégicos..."}
              {step === 3 && images.length === 0 && "Agente 2 operando: DALL-E 3 gerando as imagens baseadas nos super prompts..."}
              {images.length > 0 && "Imagens geradas com sucesso!"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {step === 2 && (
              <div className="flex flex-col items-center justify-center p-12 space-y-4">
                <Loader2 className="w-12 h-12 text-[#124675] animate-spin" />
                <p className="font-medium animate-pulse">Agente 1: Analisando foto (Vision) e criando copys...</p>
              </div>
            )}
            
            {step === 3 && images.length === 0 && (
              <div className="flex flex-col items-center justify-center p-12 space-y-4">
                <Loader2 className="w-12 h-12 text-teal-600 animate-spin" />
                <p className="font-medium animate-pulse">Agente 2: DALL-E 3 gerando imagens incríveis...</p>
                <div className="w-full border p-4 bg-slate-50 text-xs text-slate-500 font-mono rounded overflow-auto max-h-32 text-left">
                  {prompts.map((p, i) => <div key={i} className="mb-2"><strong>Prompt {i+1}:</strong> {p.substring(0, 80)}...</div>)}
                </div>
              </div>
            )}

            {images.length > 0 && (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {images.map((img, i) => (
                  <div key={i} className="group relative border rounded-lg overflow-hidden flex flex-col bg-white">
                    <div className="aspect-square bg-slate-100 flex items-center justify-center">
                      {img.url ? (
                        <a href={img.url} target="_blank" rel="noreferrer">
                          <img src={img.url} alt={`Resultado ${i+1}`} className="w-full h-full object-cover hover:scale-105 transition-transform" />
                        </a>
                      ) : (
                        <div className="text-red-500 p-4 text-center text-sm">{img.error}</div>
                      )}
                    </div>
                    <div className="p-2 bg-slate-50 border-t">
                      <p className="text-xs font-semibold">Imagem {i + 1}</p>
                      <details className="text-[10px] text-slate-500 cursor-pointer">
                         <summary>Ver Prompt</summary>
                         <p className="mt-1 font-mono leading-tight">{img.prompt}</p>
                      </details>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {step === 1 && images.length === 0 && (
              <div className="flex flex-col items-center justify-center p-12 text-slate-400 border-2 border-dashed rounded-lg">
                <Sparkles className="w-12 h-12 mb-4 opacity-50" />
                <p>Preencha os dados e inicie para ver a mágica da IA.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
