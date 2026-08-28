import React, { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Loader2, Sparkles, Wand2, Upload, RemoveFormatting, Send, ChevronRight, Check, Image as ImageIcon, Camera, Ghost, UserPlus, X, RefreshCw, Copy, ChevronDown, EyeOff, Eye, LayoutTemplate, Shirt, HelpCircle, FolderClosed, TriangleAlert } from "lucide-react";
import { cn, formatCardNumber, formatExpiry, formatName, formatPhone, formatCPFCNPJ } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { apiPost, apiGet } from "@/lib/api";

const API_URL = import.meta.env.VITE_API_URL_HOMOLOGACAO_2 || import.meta.env.VITE_API_URL || "http://localhost:3000";

type Mode = "edit" | "ghost" | "virtual" | "flat" | "remove_bg" | "ai_background" | "beautify" | "static_background" | "text_removal" | "converting";

const SmartImage = ({ src, alt, className, objectFit = "cover", priority = false }: { src: string, alt: string, className?: string, objectFit?: "cover" | "contain", priority?: boolean }) => {
  const [loaded, setLoaded] = useState(false);
  
  // Use um cache simples em memória para evitar o estado 'false' inicial se já estiver no cache do navegador
  useEffect(() => {
    const img = new Image();
    img.src = src;
    if (img.complete) {
      setLoaded(true);
    }
  }, [src]);

  return (
    <div className={cn("relative overflow-hidden bg-slate-100 w-full h-full", className)}>
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-50">
          <Loader2 className="w-5 h-5 text-slate-300 animate-spin" />
        </div>
      )}
      <img
        src={src}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        onLoad={() => setLoaded(true)}
        className={cn(
          "w-full h-full transition-opacity duration-300", // Reduzi de 500ms para 300ms para parecer mais rápido
          objectFit === "cover" ? "object-cover" : "object-contain",
          loaded ? "opacity-100" : "opacity-0"
        )}
      />
    </div>
  );
};

// --- FERRAMENTAS (MOVIDO PARA FORA PARA CACHE/MEMO) ---
const AI_TOOLS = [
  {
    id: "edit",
    label: "Editar com IA",
    icon: Sparkles,
    desc: "Refine fotos reais",
    bg: "https://mercadomind.com.br/antesxdepois/antesxdepois-editar-com-ia-antes.jpg",
    examples: [
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-editar-com-ia-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-editar-com-ia-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-editar-com-ia-mesa-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-editar-com-ia-mesa-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-editar-com-ia-cafeteria-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-editar-com-ia-cafeteria-depois.jpg" }
    ]
  },
  {
    id: "ghost",
    label: "Manequim Fantasma",
    icon: Shirt,
    desc: "Efeito 3D para roupas",
    bg: "https://mercadomind.com.br/antesxdepois/antesxdepois-manequin-fantasm-blusa-antes.jpg",
    examples: [
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-manequin-fantasm-blusa-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-manequin-fantasm-blusa-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-manequin-fantasm-calca-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-manequin-fantasm-calca-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-manequin-fantasm-blusa-azul-vermelha-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-manequin-fantasm-blusa-azul-vermelha-depois.jpg" }
    ]
  },
  {
    id: "virtual",
    label: "Modelo Virtual",
    icon: UserPlus,
    desc: "Vestir em modelos humanos",
    bg: "https://mercadomind.com.br/antesxdepois/antesxdepois-modelo-ia-antes.jpg",
    examples: [
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-modelo-ia-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-modelo-ia-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-modelo-ia-jaqueta-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-modelo-ia-jaqueta-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-modelo-ia-camisa-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-modelo-ia-camisa-depois.jpg" }
    ]
  },
  {
    id: "flat",
    label: "Vista de Cima",
    icon: Eye,
    desc: "Estilo Flat Lay estúdio",
    bg: "https://mercadomind.com.br/antesxdepois/antesxdepois-vista-de-cima-antes.jpg",
    examples: [
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-vista-de-cima-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-vista-de-cima-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-vista-de-cima-camiseta-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-vista-de-cima-camiseta-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-vista-de-cima-calca-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-vista-de-cima-calca-depois.jpg" }
    ]
  },
  {
    id: "remove_bg",
    label: "Remover Fundo",
    icon: EyeOff,
    desc: "Remoção instantânea",
    bg: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-fundo-antes.jpg",
    examples: [
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-fundo-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-fundo-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-fundo-tenis-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-fundo-tenis-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-fundo-tenis-nike-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-fundo-tenis-nike-depois.jpg" }
    ]
  },
  /* {
    id: "converting",
    label: "Imagens que Convertem",
    icon: LayoutTemplate,
    desc: "Gere fotos de alta conversão",
    bg: "https://mercadomind.com.br/antesxdepois/antesxdepois-ia-background-perfume-antes.jpg",
    examples: [
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-ia-background-perfume-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-ia-background-perfume-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-ia-background-relogio-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-ia-background-relogio-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-ia-background-sapato-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-ia-background-sapato-depois.jpg" }
    ]
  }, */
  {
    id: "ai_background",
    label: "Cenário com IA",
    icon: LayoutTemplate,
    desc: "Gere cenários únicos",
    bg: "https://mercadomind.com.br/antesxdepois/antesxdepois-editar-com-ia-cafeteria-antes.jpg",
    examples: [
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-editar-com-ia-cafeteria-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-editar-com-ia-cafeteria-depois.jpg" }
    ]
  },
  {
    id: "beautify",
    label: "Embelezador IA",
    icon: Wand2,
    desc: "Toque Final Estético",
    bg: "https://mercadomind.com.br/antesxdepois/antesxdepois-embelezar-esmalte-antes.jpg",
    examples: [
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-embelezar-esmalte-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-embelezar-esmalte-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-embelezar-blusa-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-embelezar-blusa-depois.jpg" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-embelezar-comida-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-embelezar-comida-depois.jpg" }
    ]
  },
  {
    id: "static_background",
    label: "Fundo Estático",
    icon: ImageIcon,
    desc: "Cor sólida ou Imagem",
    bg: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-fundo-tenis-depois.jpg",
    examples: [
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-fundo-tenis-antes.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-fundo-tenis-depois.jpg" }
    ]
  },
  {
    id: "text_removal",
    label: "Remover Texto",
    icon: RemoveFormatting,
    desc: "Limpeza de Marcas d'água",
    bg: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-texto-original.jpg",
    examples: [
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-texto-original.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-texto-artificial.jpg", label: "Conteúdo Digital" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-texto-original.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-texto-natural.jpg", label: "Elementos Reais" },
      { before: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-texto-original.jpg", after: "https://mercadomind.com.br/antesxdepois/antesxdepois-remover-texto-tudo.jpg", label: "Limpeza Completa" }
    ]
  }
];

export default function GenerateImagePro() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);

  const [mode, setMode] = useState<Mode>("edit");
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ w: number, h: number } | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showHelpDialog, setShowHelpDialog] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [toolToPreview, setToolToPreview] = useState<any>(null);
  const [exampleIndex, setExampleIndex] = useState(0);

  const [prompt, setPrompt] = useState("");
  const [productTitle, setProductTitle] = useState("");
  const [productDescription, setProductDescription] = useState("");
  const [copyPosition, setCopyPosition] = useState<"left" | "right">("right");
  const [customCopies, setCustomCopies] = useState<any>(null);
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
  const [credits, setCredits] = useState<{ free_balance: number, paid_balance: number } | null>(null);
  const [showNoCreditsDialog, setShowNoCreditsDialog] = useState(false);
  const [rechargeParams, setRechargeParams] = useState({ quantity: 10, method: 'PIX' as 'PIX' | 'CREDIT_CARD' });
  const [pixQrCode, setPixQrCode] = useState<{ encodedImage: string, payload: string, expirationDate: string } | null>(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number, total: number } | null>(null);
  const [generatedImages, setGeneratedImages] = useState<(string | null)[]>([]);
  const [currentResultIndex, setCurrentResultIndex] = useState(0);

  const [showCpfDialog, setShowCpfDialog] = useState(false);
  const [userCpf, setUserCpf] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [cardData, setCardData] = useState({
    name: "",
    number: "",
    expiry: "",
    cvv: ""
  });
  const [currentPaymentId, setCurrentPaymentId] = useState<string | null>(null);
  const [pixCountdown, setPixCountdown] = useState<number | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [hasMoreHistory, setHasMoreHistory] = useState(true);

  const [showRetryConfirm, setShowRetryConfirm] = useState(false);
  const [retryIndex, setRetryIndex] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- FERRAMENTAS ---
  const aiTools = AI_TOOLS;

  const allModels = [
    { id: "avery", label: "Avery", img: "https://mercadomind.com.br/modelos/model-avery.jpg" },
    { id: "sam", label: "Sam", img: "https://mercadomind.com.br/modelos/model-sam.jpg" },
    { id: "taylor", label: "Taylor", img: "https://mercadomind.com.br/modelos/model-taylor.jpg" },
    { id: "kendall", label: "Kendall", img: "https://mercadomind.com.br/modelos/model-kendall.jpg" },
    { id: "jordan", label: "Jordan", img: "https://mercadomind.com.br/modelos/model-jordan.jpg" },
    { id: "casey", label: "Casey", img: "https://mercadomind.com.br/modelos/model-casey.jpg" },
    { id: "maya", label: "Maya", img: "https://mercadomind.com.br/modelos/model-maya.jpg" },
    { id: "reece", label: "Reece", img: "https://mercadomind.com.br/modelos/model-reece.jpg" },
    { id: "lena", label: "Lena", img: "https://mercadomind.com.br/modelos/model-lena.jpg" },
    { id: "julia", label: "Julia", img: "https://mercadomind.com.br/modelos/model-julia.jpg" },
    { id: "jackson", label: "Jackson", img: "https://mercadomind.com.br/modelos/model-jackson.jpg" },
    { id: "sophia", label: "Sophia", img: "https://mercadomind.com.br/modelos/model-shopia.jpg" },
    { id: "emma", label: "Emma", img: "https://mercadomind.com.br/modelos/model-emma.jpg" },
    { id: "ava", label: "Ava", img: "https://mercadomind.com.br/modelos/model-ava.jpg" },
    { id: "zoe", label: "Zoe", img: "https://mercadomind.com.br/modelos/model-zoe.jpg" },
    { id: "fiona", label: "Fiona", img: "https://mercadomind.com.br/modelos/model-fiona.jpg" },
  ];

  const allScenes = [
    { id: "random", label: "Aleatória", img: "https://mercadomind.com.br/cenas/cena-aleatoria.jpg" },
    { id: "street", label: "Rua", img: "https://mercadomind.com.br/cenas/cena-rua.jpg" },
    { id: "bedroom", label: "Quarto", img: "https://mercadomind.com.br/cenas/cena-quarto.jpg" },
    { id: "sunset", label: "Pôr do Sol", img: "https://mercadomind.com.br/cenas/cena-por-do-sol.jpg" },
    { id: "factory", label: "Fábrica", img: "https://mercadomind.com.br/cenas/cena-fabrica.jpg" },
    { id: "studio", label: "Estúdio", img: "https://mercadomind.com.br/cenas/cena-studio.jpg" },
    { id: "coloredstudio", label: "Colorido", img: "https://mercadomind.com.br/cenas/cena-studio-colorido.jpg" },
    { id: "concretestudio", label: "Concreto", img: "https://mercadomind.com.br/cenas/cena-studio-concreto.jpg" },
    { id: "beach", label: "Praia", img: "https://mercadomind.com.br/cenas/cena-praia.jpg" },
    { id: "tropical", label: "Tropical", img: "https://mercadomind.com.br/cenas/cena-tropical.jpg" },
    { id: "library", label: "Biblioteca", img: "https://mercadomind.com.br/cenas/cena-biblioteca.jpg" },
    { id: "forest", label: "Floresta", img: "https://mercadomind.com.br/cenas/cena-floresta.jpg" },
    { id: "businessdistrict", label: "Comercial", img: "https://mercadomind.com.br/cenas/cena-distrito-comercial.jpg" },
    { id: "countryside", label: "Interior", img: "https://mercadomind.com.br/cenas/cena-interior.jpg" },
    { id: "flowers", label: "Flores", img: "https://mercadomind.com.br/cenas/cena-flores.jpg" },
    { id: "goldenlight", label: "Luz Dourada", img: "https://mercadomind.com.br/cenas/cena-luz-dourada.jpg" },
    { id: "mountain", label: "Montanha", img: "https://mercadomind.com.br/cenas/cena-montanha.jpg" },
    { id: "pool", label: "Piscina", img: "https://mercadomind.com.br/cenas/cena-piscina.jpg" },
    { id: "latincity", label: "Latina", img: "https://mercadomind.com.br/cenas/cena-cidade-latina.jpg" },
    { id: "cafe", label: "Café", img: "https://mercadomind.com.br/cenas/cena-cafe.jpg" },
    { id: "asiancity", label: "Asiática", img: "https://mercadomind.com.br/cenas/cena-cidade-asiatica.jpg" },
    { id: "nightlights", label: "Noite", img: "https://mercadomind.com.br/cenas/cena-luzes-noturnas.jpg" },
    { id: "desert", label: "Deserto", img: "https://mercadomind.com.br/cenas/cena-deserto.jpg" },
  ];

  const allPoses = [
    { id: "random", label: "Aleatória", img: "https://mercadomind.com.br/poses/pose-aleatoria.jpg" },
    { id: "standing", label: "Em Pé", img: "https://mercadomind.com.br/poses/pose-standing.webp" },
    { id: "34turn", label: "3/4 Turn", img: "https://mercadomind.com.br/poses/pose-34-turn.webp" },
    { id: "powerstance", label: "Power", img: "https://mercadomind.com.br/poses/pose-power.webp" },
    { id: "walkingforward", label: "Andando", img: "https://mercadomind.com.br/poses/pose-walking.webp" },
    { id: "handinpocket", label: "Mão Bolso", img: "https://mercadomind.com.br/poses/pose-handingpocket.webp" },
    { id: "crossedarms", label: "Cruzado", img: "https://mercadomind.com.br/poses/pose-crossdar.webp" },
    { id: "back", label: "Costas", img: "https://mercadomind.com.br/poses/pose-back.jpg" },
    { id: "overtheshoulder", label: "Sobre Ombro", img: "https://mercadomind.com.br/poses/pose-overtheshoulde.jpg" },
    { id: "seated", label: "Sentado", img: "https://mercadomind.com.br/poses/pose-seated.jpg" },
    { id: "playfulspin", label: "Giro", img: "https://mercadomind.com.br/poses/pose-playfulspin.jpg" },
    { id: "adjustingclothing", label: "Ajustando", img: "https://mercadomind.com.br/poses/pose-adjustingclothing.jpg" },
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
          const MAX_SIZE = 4096;
          if (width > MAX_SIZE || height > MAX_SIZE) {
            if (width > height) { height = Math.round((height * MAX_SIZE) / width); width = MAX_SIZE; }
            else { width = Math.round((width * MAX_SIZE) / height); height = MAX_SIZE; }
          }
          canvas.width = width; canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) { ctx.fillStyle = 'white'; ctx.fillRect(0, 0, width, height); ctx.drawImage(img, 0, 0, width, height); resolve(canvas.toDataURL('image/jpeg', 0.95)); }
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
        img.onload = () => { setDimensions({ w: img.width, h: img.height }); setActiveStep(2); setLoading(false); };
        img.src = optimized;
      } catch (err) { toast({ title: "ERRO", variant: "destructive" }); setLoading(false); }
    }
  };

  useEffect(() => {
    let timer: any;
    if (pixCountdown !== null && pixCountdown > 0) {
      timer = setInterval(() => {
        setPixCountdown(prev => (prev !== null && prev > 0) ? prev - 1 : 0);
      }, 1000);
    } else if (pixCountdown === 0) {
      setPixQrCode(null);
      setPixCountdown(null);
      setShowNoCreditsDialog(false);
      toast({
        title: "PIX Expirado",
        description: "O tempo para pagamento expirou. Gere um novo código se desejar.",
        variant: "warning"
      });
    }
    return () => clearInterval(timer);
  }, [pixCountdown]);

  const fetchCredits = async () => {
    try {
      const data = await apiGet("/api/ia/credits");
      setCredits(data);
    } catch (err) {
      console.error("Erro ao buscar créditos:", err);
    }
  };

  const fetchHistory = async (reset = false) => {
    if (historyLoading) return;
    setHistoryLoading(true);
    const pageToFetch = reset ? 1 : historyPage;
    try {
      const data = await apiGet(`/api/ia/studio-history?page=${pageToFetch}&limit=12`);
      if (reset) {
        setHistory(data.history);
        setHistoryPage(2);
      } else {
        setHistory(prev => [...prev, ...data.history]);
        setHistoryPage(prev => prev + 1);
      }
      setHasMoreHistory(data.page < data.totalPages);
      setShowHistoryModal(true);
    } catch (err) {
      console.error("Erro ao buscar histórico:", err);
      toast({ title: "Erro na Galeria", description: "Não foi possível carregar o histórico.", variant: "destructive" });
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    fetchCredits();
  }, []);

  const handleRecharge = async () => {
    setIsProcessingPayment(true);
    try {
      const payload: any = userCpf ? { ...rechargeParams, cpfCnpj: userCpf.replace(/\D/g, '') } : { ...rechargeParams };

      if (rechargeParams.method === 'CREDIT_CARD') {
        const [month, year] = cardData.expiry.split('/');
        payload.creditCard = {
          holderName: cardData.name,
          number: cardData.number.replace(/\D/g, ''),
          expiryMonth: month,
          expiryYear: '20' + year,
          ccv: cardData.cvv
        };
        payload.creditCardHolderInfo = {
          name: cardData.name,
          email: '', // Backend vai pegar do Auth
          cpfCnpj: (userCpf || '').replace(/\D/g, ''),
          postalCode: "01311000",
          addressNumber: "1000",
          phone: phoneNumber.replace(/\D/g, '')
        };
      }

      const data = await apiPost('/api/asaas/checkout-recharge', payload);

      if (data.paymentId) setCurrentPaymentId(data.paymentId);

      if (rechargeParams.method === 'PIX' && data.pix) {
        setPixQrCode(data.pix);
        setPixCountdown(90); // 1min e 30s exatamente
        setIsProcessingPayment(false);
      } else if (rechargeParams.method === 'CREDIT_CARD') {
        // Iniciar Polling de verificação automática para Cartão
        toast({ title: "Processando...", description: "Validando cartão. Não feche esta tela." });

        let attempts = 0;
        const maxAttempts = 30; // 90 segundos de paciência (Asaas pode demorar um pouco)

        const checkInterval = setInterval(async () => {
          attempts++;
          try {
            const res = await apiGet(`/api/asaas/check-payment/${data.paymentId}`);

            if (res.added || res.processed) {
              clearInterval(checkInterval);
              await fetchCredits();
              setPixQrCode(null);
              setShowNoCreditsDialog(false);
              toast({ title: "Sucesso!", description: "Recarga concluída!" });
              setCardData({ name: "", number: "", expiry: "", cvv: "" });
              setIsProcessingPayment(false);
            } else if (attempts >= maxAttempts) {
              clearInterval(checkInterval);
              setIsProcessingPayment(false);
              toast({
                title: "Quase lá!",
                description: "Seu pagamento foi recebido e está em processamento final. Os créditos entrarão em instantes.",
                variant: "warning"
              });
            }
          } catch (err: any) {
            console.warn(`[Polling] Tentativa ${attempts}/${maxAttempts} falhou. Continuando...`, err.message);

            // Se chegarmos no limite mesmo com erros, encerramos o giro do botão
            if (attempts >= maxAttempts) {
              clearInterval(checkInterval);
              setIsProcessingPayment(false);
              toast({
                title: "Aguardando Confirmação",
                description: "Não conseguimos verificar o status em tempo real, mas não se preocupe: assim que o Asaas confirmar, seus créditos cairão automaticamente.",
                variant: "warning"
              });
            }
          }
        }, 3000);
      } else if (data.invoiceUrl) {
        window.location.href = data.invoiceUrl;
        setIsProcessingPayment(false);
      } else {
        setIsProcessingPayment(false);
        toast({ title: "Aviso", description: "Não foi possível gerar a fatura.", variant: "destructive" });
      }
    } catch (err: any) {
      setIsProcessingPayment(false);
      const msg = String(err.message || "");
      if (msg.includes('CPF_REQUIRED') || msg.toLowerCase().includes('cpf')) {
        setShowCpfDialog(true);
        return;
      }
      toast({ title: "ERRO", description: err.message || "Erro ao processar", variant: "destructive" });
    }
  };

  const getOverlayConfig = (version: number) => {
    if (version === 2) return { type: "callout" };
    if (version === 3) return { type: "cards" };
    if (version === 4) return { type: "title_top" };
    if (version === 6) return { type: "title_side" };
    return null;
  };

  const loadingSteps = [
    "Gerando cópias estratégicas com IA...",
    "Analisando proporções do produto...",
    "Removendo elementos indesejados...",
    "Injetando iluminação de estúdio...",
    "Refinando texturas e detalhes...",
    "Gerando cenário contextualizado...",
    "Finalizando pós-produção profissional..."
  ];

  const applyMarketingOverlaysToImage = async (base64: string, version: number, position: "left" | "right", copies?: any): Promise<string> => {
    const copiesToUse = copies || customCopies;

    return new Promise((resolve) => {
      const config = getOverlayConfig(version);
      if (!config || !copiesToUse) return resolve(base64);

      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 1080;
        canvas.height = 1080;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(base64);
        ctx.drawImage(img, 0, 0, 1080, 1080);

        if (config.type === "callout") {
          const arrows = copiesToUse?.arrows;
          if (!arrows || !Array.isArray(arrows)) return resolve(base64);

          // 📝 Título Elegante no Topo (Versão 2)
          if (version === 2) {
            ctx.save();
            ctx.textAlign = "left";
            ctx.fillStyle = "#1e293b";
            ctx.font = "900 48px Inter, sans-serif";
            ctx.shadowColor = "rgba(255,255,255,0.8)";
            ctx.shadowBlur = 10;
            const titleLines = productTitle.match(/.{1,40}(\s|$)/g) || [productTitle];
            titleLines.slice(0, 2).forEach((line: string, i: number) => ctx.fillText(line.trim(), 80, 100 + (i * 55)));
            ctx.restore();
          }

          ctx.save();
          const p = 580; // Margin right
          
          arrows.forEach((arrow, i) => {
            const y = 200 + (i * 180);
            
            ctx.fillStyle = "#1e293b";
            ctx.font = "900 34px Inter, sans-serif";
            ctx.textAlign = "left";
            ctx.fillText(arrow.q.toUpperCase(), p, y);

            ctx.fillStyle = "#64748b";
            ctx.font = "600 18px Inter, sans-serif";
            const words = arrow.a.split(" ");
            let line = "";
            let ly = y + 35;
            for(let n=0; n<words.length; n++) {
              let test = line + words[n] + " ";
              if (ctx.measureText(test).width > 420 && n > 0) {
                ctx.fillText(line.trim(), p, ly);
                line = words[n] + " ";
                ly += 22;
              } else { line = test; }
            }
            ctx.fillText(line.trim(), p, ly);

            // Seta amarela curva (mais curta e assertiva)
            ctx.strokeStyle = "#facc15";
            ctx.lineWidth = 6;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(p - 20, y + 10);
            ctx.quadraticCurveTo(p - 80, y + 15, p - 100, y - 5);
            ctx.stroke();

            // Ponta da seta
            ctx.save();
            ctx.translate(p - 100, y - 5);
            ctx.rotate(-Math.PI / 4.5);
            ctx.beginPath();
            ctx.moveTo(-12, 0); ctx.lineTo(0,0); ctx.lineTo(-4,-10);
            ctx.stroke();
            ctx.restore();
          });
          ctx.restore();
        }
        else if (config.type === "title_top") {
          ctx.save();
          ctx.textAlign = "center";
          
          const titleToUse = copiesToUse?.headline_card4?.title?.replace("\\n", " ") || productTitle;
          const subtitleToUse = copiesToUse?.headline_card4?.subtitle || "";

          ctx.fillStyle = "#1e293b";
          ctx.font = "900 64px Inter, sans-serif";
          const titleLines = titleToUse.match(/.{1,25}(\s|$)/g) || [titleToUse];
          titleLines.forEach((line: string, i: number) => ctx.fillText(line.trim(), canvas.width / 2, 120 + (i * 75)));

          ctx.fillStyle = "#64748b";
          ctx.font = "700 38px Inter, sans-serif";
          const subLines = subtitleToUse.match(/.{1,45}(\s|$)/g) || [subtitleToUse];
          subLines.forEach((line: string, i: number) => ctx.fillText(line.trim(), canvas.width / 2, 120 + (titleLines.length * 75) + 35 + (i * 45)));
          ctx.restore();
        }
        else if (config.type === "title_side") {
          ctx.save();
          const isLeftText = position === "right";
          const p = isLeftText ? 560 : 80;
          ctx.textAlign = "left";

          const title = copiesToUse?.headline_card6?.title || productTitle;
          const subtitle = copiesToUse?.headline_card6?.subtitle || "";

          ctx.fillStyle = "#1e293b";
          ctx.font = "900 48px Inter, sans-serif";
          const titleLines = title?.split("\\n") || title?.split("\n") || title?.match(/.{1,16}(\s|$)/g) || [];
          titleLines.forEach((line: string, i: number) => ctx.fillText(line.trim(), p, 320 + (i * 60)));

          ctx.fillStyle = "#64748b";
          ctx.font = "600 20px Inter, sans-serif";
          const subLines = subtitle?.match(/.{1,35}(\s|$)/g) || [];
          subLines.forEach((line: string, i: number) => ctx.fillText(line.trim(), p, 320 + (titleLines.length * 60) + 20 + (i * 30)));
          ctx.restore();
        }
        else if (config.type === "cards") {
          const cards = copiesToUse?.cards;
          if (!cards || !Array.isArray(cards)) return resolve(base64);
          const cardWidth = canvas.width * 0.44;
          const cardHeight = cards.length > 2 ? canvas.height * 0.14 : canvas.height * 0.18;
          const spacing = canvas.height * 0.015;
          const startY = (canvas.height - (cards.length * (cardHeight + spacing))) / 2 + 20;
          const marginX = canvas.width * 0.04;

          cards.forEach((copy, idx) => {
            const x = position === "left" ? marginX : canvas.width - cardWidth - marginX;
            const y = startY + idx * (cardHeight + spacing);

            ctx.save();
            ctx.shadowColor = "rgba(0,0,0,0.1)";
            ctx.shadowBlur = 30;
            ctx.shadowOffsetY = 15;
            ctx.fillStyle = "rgba(255, 255, 255, 0.98)";
            const r = 30;
            ctx.beginPath();
            ctx.moveTo(x + r, y); ctx.lineTo(x + cardWidth - r, y);
            ctx.quadraticCurveTo(x + cardWidth, y, x + cardWidth, y + r);
            ctx.lineTo(x + cardWidth, y + cardHeight - r);
            ctx.quadraticCurveTo(x + cardWidth, y + cardHeight, x + cardWidth - r, y + cardHeight);
            ctx.lineTo(x + r, y + cardHeight);
            ctx.quadraticCurveTo(x, y + cardHeight, x, y + cardHeight - r);
            ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
            ctx.closePath();
            ctx.fill();
            ctx.restore();

            ctx.fillStyle = "#1e293b";
            ctx.font = `900 ${cards.length > 2 ? '22px' : '28px'} Inter, sans-serif`;
            const qHeader = copy.q.toUpperCase();
            ctx.fillText(qHeader, x + 40, y + cardHeight * 0.35);

            ctx.fillStyle = "#64748b";
            ctx.font = `600 ${cards.length > 2 ? '21px' : '26px'} Inter, sans-serif`;
            const maxWidth = cardWidth - 110;
            const words = copy.a.split(" ");
            let line = "";
            let lineY = y + cardHeight * 0.58;

            for (let n = 0; n < words.length; n++) {
              const testLine = line + words[n] + " ";
              const metrics = ctx.measureText(testLine);
              if (metrics.width > maxWidth && n > 0) {
                ctx.fillText(line.trim(), x + 95, lineY);
                line = words[n] + " ";
                lineY += cards.length > 2 ? 19 : 24;
              } else {
                line = testLine;
              }
            }
            ctx.fillText(line.trim(), x + 95, lineY);

            ctx.fillStyle = "#22c55e";
            ctx.beginPath(); ctx.arc(x + 65, y + cardHeight * 0.65, 20, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = "white"; ctx.lineWidth = 4;
            ctx.beginPath(); ctx.moveTo(x + 57, y + cardHeight * 0.65); ctx.lineTo(x + 63, y + cardHeight * 0.71); ctx.lineTo(x + 73, y + cardHeight * 0.59); ctx.stroke();
          });
        }

        resolve(canvas.toDataURL("image/png", 1.0));
      };
      img.src = base64;
    });
  };

  const [currentLoadingStep, setCurrentLoadingStep] = useState(0);

  useEffect(() => {
    if (loading) {
      const interval = setInterval(() => {
        setCurrentLoadingStep(prev => (prev + 1) % loadingSteps.length);
      }, 2500);
      return () => clearInterval(interval);
    } else {
      setCurrentLoadingStep(0);
    }
  }, [loading]);



  const makeSquareImage = async (base64: string, targetSize = 1080): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        // Se já for quadrado perfeito no tamanho exato, pula processamento
        if (img.width === targetSize && img.height === targetSize) {
          return resolve(base64);
        }

        const canvas = document.createElement("canvas");
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(base64);

        // Preenche com BRANCO em vez de transparente para evitar bordas pretas na IA
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, targetSize, targetSize);

        // Calcula a nova proporção sem esticar (Object Fit: Contain)
        const scale = Math.min(targetSize / img.width, targetSize / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        const dx = (targetSize - w) / 2;
        const dy = (targetSize - h) / 2;

        ctx.drawImage(img, dx, dy, w, h);

        // Exporta como PNG (Qualidade Max)
        resolve(canvas.toDataURL("image/png", 1.0));
      };
      img.src = base64;
    });
  };

  const handleGenerate = async () => {
    if (!originalImage) return toast({ title: "Ops!", description: "Imagem ausente." });

    const totalCredits = (credits?.free_balance || 0) + (credits?.paid_balance || 0);

    try {
      setLoading(true);
      const options: any = { padding: "0", scaling: "fit", horizontalAlignment: "center", verticalAlignment: "center", referenceBox: "originalImage" };
      const getRandom = (arr: any[]) => { const items = arr.filter(i => i.id !== 'random'); return items[Math.floor(Math.random() * items.length)].id; };

      if (mode === "virtual") {
        options['virtualModel.mode'] = 'ai.auto';
        options['virtualModel.model.preset.name'] = virtualModel.model === 'random' ? getRandom(allModels) : virtualModel.model;
        options['virtualModel.scene.preset.name'] = virtualModel.scene === 'random' ? getRandom(allScenes) : virtualModel.scene;
        options['virtualModel.pose'] = virtualModel.pose === 'random' ? getRandom(allPoses) : virtualModel.pose;
        options['virtualModel.size'] = dimensions && (dimensions.h / dimensions.w > 1.1) ? 'PORTRAIT_HD_4_3' : 'SQUARE_HD';
        options['removeBackground'] = false; options['shadow.mode'] = "ai.soft";
      } else if (mode === "ghost") {
        options['ghostMannequin.mode'] = 'ai.auto';
        if (ghostPrompt) options['ghostMannequin.prompt'] = ghostPrompt;
        options['ghostMannequin.size'] = 'SQUARE_HD';
        options['removeBackground'] = false; options['shadow.mode'] = "ai.soft";
      } else if (mode === "edit") {
        options['editWithAI.mode'] = 'ai.auto'; options['editWithAI.prompt'] = prompt || 'refine'; options['editWithAI.seed'] = 117879368; options['removeBackground'] = false;
      } else if (mode === "flat") {
        options['flatLay.mode'] = 'ai.auto'; options['removeBackground'] = false;
      } else if (mode === "ai_background") {
        options['background.prompt'] = prompt || 'professional product photography'; options['background.expandPrompt.mode'] = 'ai.auto'; options['background.seed'] = 117879368; options['removeBackground'] = true; options['shadow.mode'] = "ai.soft";
      } else if (mode === "beautify") {
        options['beautify.mode'] = beautifyMode; options['beautify.seed'] = 117879368; options['removeBackground'] = false;
      } else if (mode === "static_background") {
        options['removeBackground'] = true;
        if (bgType === "image" && backgroundImage) { options['background.imageBase64'] = backgroundImage; delete options['background.color']; }
        else if (bgType === "color") { options['background.color'] = backgroundColor.replace("#", ""); delete options['background.imageBase64']; }
        options['shadow.mode'] = "ai.soft";
      } else if (mode === "text_removal") {
        options['textRemoval.mode'] = textRemovalMode; options['removeBackground'] = false;
      }
      else if (mode === "converting") {
        options['productTitle'] = productTitle;
      }

      if (mode === "converting") {
        const totalCost = 200 * 6;
        if (totalCredits < totalCost) {
          setLoading(false);
          return setShowNoCreditsDialog(true);
        }

        // Antes de tudo, gera as copys inteligentes se o título e descrição estiverem presentes
        let currentCopies = customCopies;
        try {
          const copiesData = await apiPost("/api/ia/marketing-copies", {
            title: productTitle,
            description: productDescription
          });
          setCustomCopies(copiesData);
          currentCopies = copiesData;
        } catch (err) {
          console.warn("Falah ao gerar copys inteligentes, usando padrão.", err);
        }

        // Antes de enviar para API, ajeita as proporções da imagem p/ quadrado (E-Commerce Standard)
        const squareBase64 = await makeSquareImage(originalImage, 1080);

        // 4. Inicia loop de geração com feedback em tempo real
        setBatchProgress({ current: 0, total: 6 });
        const results: (string | null)[] = new Array(6).fill(null);
        setGeneratedImages([...results]); // Reseta o grid visual
        setLoading(false); // Remove overlay de carregamento global
        setActiveStep(3); // Vai para a galeria de resultados IMEDIATAMENTE

        for (let i = 1; i <= 6; i++) {
          try {
            setBatchProgress({ current: i, total: 6 });
            // Removemos qualquer padding forçado; Photoroom cuida disso nativamente
            const vPadding = "0";
            const versionOptions = { ...options, productTitle, version: i, padding: vPadding };

            const data = await apiPost("/api/ia/studio-processor", {
              imageBase64: squareBase64,
              options: versionOptions,
              mode,
              skipHistory: true
            });

            if (!data.imageBase64) throw new Error("Sem imagem");

            let finalImage = data.imageBase64;

            if (getOverlayConfig(i)) {
              try {
                finalImage = await applyMarketingOverlaysToImage(data.imageBase64, i, copyPosition, currentCopies);
              } catch {}
            }

            try {
              await apiPost("/api/ia/save-history", {
                imageBase64: finalImage,
                mode: "converting",
                prompt: `Kit Conversão - Foto ${i}: ${productTitle}`,
                options: versionOptions
              });
            } catch {}

            results[i-1] = finalImage;
            setGeneratedImages([...results]); // Atualiza o grid em tempo real
            
            if (data.credits) {
              setCredits({ free_balance: data.credits.free, paid_balance: data.credits.paid });
            }
            await new Promise(r => setTimeout(r, 400));
          } catch (itemErr: any) {
            console.error(`Falha imagem ${i}:`, itemErr.message);
            results[i-1] = "FAILED"; // Marca como falho explicitamente
            setGeneratedImages([...results]);
          }
        }

        setBatchProgress(null);
        const firstValid = results.findIndex(r => r !== null && r !== "FAILED");
        if (firstValid !== -1) {
          setProcessedImage(results[firstValid]);
          setCurrentResultIndex(firstValid);
        }
      } else {
        if (totalCredits < 200) {
          setLoading(false);
          return setShowNoCreditsDialog(true);
        }
        const data = await apiPost("/api/ia/studio-processor", { imageBase64: originalImage, options, mode });
        setProcessedImage(data.imageBase64);
        setGeneratedImages([data.imageBase64]);
        setCurrentResultIndex(0);
        if (data.credits) {
          setCredits({ free_balance: data.credits.free, paid_balance: data.credits.paid });
        } else {
          fetchCredits(); // Fallback
        }
        setActiveStep(3);
      }
    } catch (err: any) {
      if (err.status === 403 || err.message?.includes("Saldo insuficiente")) {
        setShowNoCreditsDialog(true);
      } else {
        toast({ title: "ERRO", description: err.message, variant: "destructive" });
      }
    } finally {
      setLoading(false);
    }
  };

  const retrySingleImage = async (index: number) => {
    if (!originalImage) return;
    const version = index + 1;
    setLoading(true);
    setShowRetryConfirm(false);

    try {
      const squareBase64 = await makeSquareImage(originalImage, 1080);
      const vPadding = version === 1 ? "0" : "0.05";
      const optionsBase: any = { padding: vPadding, scaling: "fit", horizontalAlignment: "center", verticalAlignment: "center", referenceBox: "originalImage" };
      const versionOptions = { ...optionsBase, productTitle, version };

      const data = await apiPost("/api/ia/studio-processor", {
        imageBase64: squareBase64,
        options: versionOptions,
        mode: "converting",
        skipHistory: true
      });

      if (data.imageBase64) {
        let finalImage = data.imageBase64;
        if (getOverlayConfig(version)) {
          try {
            finalImage = await applyMarketingOverlaysToImage(data.imageBase64, version, copyPosition, customCopies);
          } catch {}
        }

        try {
          await apiPost("/api/ia/save-history", {
            imageBase64: finalImage,
            mode: "converting",
            prompt: `Kit Conversão - Foto ${version} (Retry Prompt): ${productTitle}`,
            options: versionOptions
          });
        } catch {}

        const newResults = [...generatedImages];
        newResults[index] = finalImage;
        setGeneratedImages(newResults);
        setProcessedImage(finalImage);
        setCurrentResultIndex(index);

        if (data.credits) {
          setCredits({ free_balance: data.credits.free, paid_balance: data.credits.paid });
        }
        toast({ title: "Sucesso!", description: `Foto ${version} recuperada.` });
      }
    } catch (err: any) {
      toast({ title: "Erro no Retry", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleRetryFailed = async () => {
    if (mode !== "converting" || !originalImage) return;
    
    setLoading(true);
    const results = [...generatedImages];
    const totalToRetry = results.filter(r => r === null).length;
    let currentRetry = 0;

    try {
      const squareBase64 = await makeSquareImage(originalImage, 1080);
      const optionsBase: any = { padding: "0.15", scaling: "fit", horizontalAlignment: "center", verticalAlignment: "center", referenceBox: "originalImage" };

      for (let i = 1; i <= 6; i++) {
        if (results[i - 1] === null) {
          currentRetry++;
          setBatchProgress({ current: currentRetry, total: totalToRetry });
          
          try {
            const versionOptions = { ...optionsBase, productTitle, version: i };
            const data = await apiPost("/api/ia/studio-processor", {
              imageBase64: squareBase64,
              options: versionOptions,
              mode: "converting",
              skipHistory: true
            });

            if (data.imageBase64) {
              let finalImage = data.imageBase64;
              if (getOverlayConfig(i)) {
                try {
                  finalImage = await applyMarketingOverlaysToImage(data.imageBase64, i, copyPosition);
                } catch {}
              }

              try {
                await apiPost("/api/ia/save-history", {
                  imageBase64: finalImage,
                  mode: "converting",
                  prompt: `Kit Conversão - Foto ${i} (Retry): ${productTitle}`,
                  options: versionOptions
                });
              } catch {}

              results[i - 1] = finalImage;
              setGeneratedImages([...results]); // Update UI incrementally
              setProcessedImage(finalImage);
              setCurrentResultIndex(i-1);

              if (data.credits) {
                setCredits({ free_balance: data.credits.free, paid_balance: data.credits.paid });
              }
            }
          } catch (err: any) {
            console.error(`Retry failed for image ${i}:`, err.message);
          }
        }
      }
    } catch (err) {
      toast({ title: "ERRO", description: "Falha ao processar tentativa de recuperação.", variant: "destructive" });
    } finally {
      setLoading(false);
      setBatchProgress(null);
    }
  };

  const helpContent: Record<Mode, { title: string, explanation: string }> = {
    edit: { title: "Editar com IA", explanation: "Esta ferramenta permite que você refine fotos reais através de comandos de texto. Você pode pedir para mudar o ângulo da câmera, ajustar a iluminação para 'luz matinal' ou até mesmo trocar o cenário mantendo o produto intacto. É ideal para transformar fotos amadoras em produções profissionais de estúdio." },
    ghost: { title: "Manequim Fantasma", explanation: "O efeito de Manequim Fantasma ou 'Ghost Mannequin' remove o manequim físico da foto, deixando apenas o formato 3D da roupa. Isso dá profundidade e um aspecto profissional à sua peça, destacando o caimento sem distrações." },
    virtual: { title: "Modelo Virtual", explanation: "Com o Modelo Virtual, você pode 'vestir' suas peças de roupa em modelos gerados por IA. Selecione o rosto, a pose e o cenário que melhor combinam com sua marca para criar catálogos de moda de alta conversão sem os custos de uma sessão fotográfica real." },
    flat: { title: "Vista de Cima (Flat Lay)", explanation: "O estilo Flat Lay é essencial para catálogos de e-commerce. A IA processa sua foto para dar o ângulo perfeito de 90 graus (visto de cima), ajustando sombras e perspectiva para que o produto pareça organizado profissionalmente em uma superfície plana." },
    remove_bg: { title: "Remover Fundo", explanation: "Software de precisão industrial que recorta o objeto principal da imagem com extrema nitidez. Detecta cabelos, transparências e bordas complexas, entregando o produto isolado pronto para qualquer composição." },
    ai_background: { title: "Cenário com IA", explanation: "Transforme fotos simples em anúncios de alto nível. Descreva o ambiente (ex: 'em uma mesa rústica de madeira com plantas ao fundo') e a IA gerará um cenário contextualizado que respeita a luz e a sombra originais do seu produto." },
    beautify: { title: "Embelezador IA", explanation: "Um sistema de pós-produção automática. Ele ajusta cores, nitidez, brilho e contraste focando em realçar as texturas e detalhes que tornam seu produto desejável, garantindo que ele se destaque na vitrine digital." },
    static_background: { title: "Fundo Estático", explanation: "Substitua o fundo da sua foto por cores sólidas ou imagens personalizadas. Ideal para manter a consistência visual no seu catálogo ou para criar variações de cor rapidamente para o mesmo produto." },
    text_removal: { title: "Remover Texto", explanation: "Limpe suas imagens removendo marcas d'água, logotipos ou qualquer texto indesejado. A IA preenche o espaço de forma inteligente, mantendo a textura original da superfície." }
  };


  return (
    <div className="flex-1 flex flex-col animate-in fade-in duration-500">
      {/* OVERLAY DE CARREGAMENTO PREMIUM */}
      {loading && (
        <div className="fixed inset-0 z-[100] bg-white/95 backdrop-blur-xl flex flex-col items-center justify-center animate-in fade-in duration-500">
          {/* Caixa Central Estilo App Icon */}
          <div className="relative w-40 h-40 bg-slate-50 flex flex-col items-center justify-center gap-4 rounded-[2.5rem] border-[4px] border-[#0F182C] shadow-sm">
            <Loader2 className="w-8 h-8 animate-spin text-[#0F182C]" />
            <div className="bg-slate-200/50 px-4 py-1.5 rounded-full border border-slate-300/20">
              <span className="text-[9px] font-black text-[#0F182C] uppercase tracking-widest leading-none">
                {batchProgress ? `Gerando ${batchProgress.current}/${batchProgress.total}` : "Processando"}
              </span>
            </div>
          </div>

          <div className="mt-10 text-center flex flex-col items-center">
            <h3 className="text-lg font-black text-[#0F182C] tracking-tight uppercase">Estúdio IA está trabalhando</h3>

            {/* Progress Bar (Linha Fina) */}
            <div className="w-64 h-1 bg-slate-100 mt-4 rounded-full overflow-hidden relative">
              <div
                className="absolute inset-y-0 left-0 bg-[#0F182C] transition-all duration-1000 ease-out"
                style={{ width: `${((currentLoadingStep + 1) / loadingSteps.length) * 100}%` }}
              />
            </div>

            <p className="text-[11px] font-bold text-slate-400 mt-4 tracking-wide relative">
              <span className="animate-pulse">{loadingSteps[currentLoadingStep]}...</span>
            </p>
          </div>
        </div>
      )}

      <div className="border-b bg-white sticky top-0 z-50 shadow-sm">
        <div className="px-4 py-3 md:px-6 md:py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">Estúdio Pro</h1>


            <button onClick={() => fetchHistory(true)} className="flex items-center gap-2 px-4 py-2 bg-slate-50 hover:bg-slate-100 rounded-2xl transition-all border border-slate-100 text-slate-500 hover:text-blue-600 group">
              <FolderClosed className="w-5 h-5 group-hover:scale-110 transition-transform" />
              <span className="text-[10px] font-black uppercase tracking-widest hidden md:block">Galeria</span>
            </button>

            {credits && (
              <div className="bg-blue-50 border border-blue-100 px-4 py-1.5 rounded-2xl flex items-center gap-2">

                <div className="flex flex-col">
                  <span className="text-[10px] font-black text-blue-600 uppercase leading-none">
                    {Math.floor(((credits.free_balance || 0) + (credits.paid_balance || 0)) / 200)} Fotos
                  </span>
                  <span className="text-[8px] font-bold text-blue-400 uppercase tracking-tighter leading-none">
                    Restantes
                  </span>
                </div>
              </div>
            )}
          </div>

          <Button
            onClick={() => setShowNoCreditsDialog(true)}
            variant="outline"
            className="flex items-center gap-2 rounded-2xl border-2 border-blue-600 text-blue-600 hover:bg-blue-600 hover:text-white bg-white shadow-sm transition-all shadow-blue-600/20 hover:shadow-blue-600/40"
          >
            <Sparkles className="w-4 h-4 fill-current" />
            <span className="hidden sm:inline font-black uppercase tracking-widest text-[10px]">Recarregar</span>
          </Button>
        </div>
      </div>

      <div className="flex-1 p-4 md:p-8 space-y-6 md:space-y-8 bg-slate-50/50 min-h-screen">
        {activeStep === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {AI_TOOLS.map((tool) => (
              <div key={tool.id} onClick={() => { setToolToPreview(tool); setShowPreviewModal(true); }} className="group cursor-pointer bg-white border border-slate-100 rounded-3xl p-8 hover:border-[#0F182C] hover:shadow-xl transition-all flex flex-col items-center text-center space-y-4">
                <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center group-hover:bg-[#0F182C] transition-colors"><tool.icon className="w-8 h-8 text-blue-600 group-hover:text-white" /></div>
                <div className="space-y-1"><h3 className="font-bold text-slate-900 text-lg group-hover:text-blue-600 transition-colors uppercase tracking-tight">{tool.label}</h3><p className="text-slate-400 text-[10px] font-bold uppercase tracking-tighter">{tool.desc}</p></div>
              </div>
            ))}
          </div>
        )}

        <Dialog open={showPreviewModal} onOpenChange={(open) => { setShowPreviewModal(open); if (!open) setExampleIndex(0); }}>
          <DialogContent className="max-w-2xl rounded-3xl p-0 overflow-hidden border-none shadow-2xl bg-white focus:outline-none">
            <div className="flex flex-col">
              <div className="relative aspect-video overflow-hidden bg-slate-50 group/carousel">
                {toolToPreview?.examples ? (
                  <div className="h-full w-full flex">
                    <div className="flex-1 relative border-r border-white/20">
                      <SmartImage src={toolToPreview.examples[exampleIndex].before} alt="Antes" priority objectFit={toolToPreview.id === "text_removal" ? "contain" : "cover"} />
                      <div className="absolute top-6 left-6 bg-black/40 backdrop-blur-md px-4 py-1.5 rounded-full text-[10px] font-black text-white uppercase border border-white/20">ANTES</div>
                    </div>
                    <div className="flex-1 relative">
                      <SmartImage src={toolToPreview.examples[exampleIndex].after} alt="Depois" priority objectFit={toolToPreview.id === "text_removal" ? "contain" : "cover"} />
                      <div className="absolute top-6 right-6 bg-primary/60 backdrop-blur-md px-4 py-1.5 rounded-full text-[10px] font-black text-white uppercase border border-white/20">DEPOIS</div>
                    </div>
                    {toolToPreview.examples.length > 1 && (<><button onClick={() => setExampleIndex((prev) => (prev > 0 ? prev - 1 : toolToPreview.examples.length - 1))} className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 rounded-full flex items-center justify-center shadow-lg hover:bg-white transition-all z-10"><ChevronRight className="w-5 h-5 rotate-180" /></button><button onClick={() => setExampleIndex((prev) => (prev < toolToPreview.examples.length - 1 ? prev + 1 : 0))} className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 rounded-full flex items-center justify-center shadow-lg hover:bg-white transition-all z-10"><ChevronRight className="w-5 h-5" /></button></>)}
                  </div>
                ) : (<SmartImage src={toolToPreview?.bg} alt="Preview" />)}
              </div>
              <div className="p-8 flex flex-col items-center gap-4">
                <div className="text-center">
                    <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tighter">{toolToPreview?.label}</h2>
                    {toolToPreview?.examples[exampleIndex]?.label && (
                        <p className="text-blue-600 text-[10px] font-black uppercase tracking-[2px] mt-1 bg-blue-50 px-3 py-1 rounded-full inline-block">
                            {toolToPreview.examples[exampleIndex].label}
                        </p>
                    )}
                    <p className="text-slate-400 text-[10px] font-black uppercase tracking-[3px] mt-2 italic">{toolToPreview?.desc}</p>
                </div>
                <Button onClick={() => { setMode(toolToPreview.id); setShowPreviewModal(false); setActiveStep(2); }} className="w-full h-14 rounded-2xl bg-[#0F182C] text-white font-black uppercase tracking-[3px] text-xs hover:scale-[1.02] transition-transform active:scale-95 shadow-xl">Prosseguir para o Estúdio</Button>
                {toolToPreview?.examples?.length > 1 && (<div className="flex gap-1.5">{toolToPreview.examples.map((_: any, i: number) => (<div key={i} className={cn("w-1.5 h-1.5 rounded-full transition-all", i === exampleIndex ? "bg-primary w-4" : "bg-slate-200")} />))}</div>)}
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={showHelpDialog} onOpenChange={setShowHelpDialog}>
          <DialogContent className="max-w-md rounded-3xl p-8 bg-white border-none shadow-2xl">
            <div className="space-y-6">
              <div className="w-12 h-12 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-600">
                <HelpCircle className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-black uppercase tracking-tight text-[#0F182C]">{helpContent[mode]?.title}</h2>
                <div className="h-1 w-12 bg-primary rounded-full" />
              </div>
              <p className="text-sm font-medium text-slate-500 leading-relaxed">
                {helpContent[mode]?.explanation}
              </p>
              <Button onClick={() => setShowHelpDialog(false)} className="w-full h-12 rounded-xl bg-[#0F182C] text-white font-black uppercase tracking-widest text-[10px]">
                Entendi
              </Button>
            </div>
          </DialogContent>
        </Dialog>



        <Dialog open={showNoCreditsDialog} onOpenChange={setShowNoCreditsDialog}>
          <DialogContent className="max-w-md rounded-3xl p-6 bg-white border-none shadow-2xl overflow-y-auto max-h-[90vh]">
            <div className="space-y-4">
              <div className="flex flex-col items-center text-center space-y-2">
                <div className="w-12 h-4 rounded-2xl flex items-center justify-center">
                </div>
                <h2 className="text-xl font-black uppercase tracking-tight text-[#0F182C]">Recarregar Estúdio</h2>
                <p className="text-[11px] font-medium text-slate-400 leading-relaxed px-4">
                  Trabalhe com autonomia. Cada foto custa apenas <strong className="text-[#0F182C]">R$ 5,00</strong>.
                </p>
              </div>

              {!pixQrCode ? (
                <>
                  <div className="bg-slate-50 border border-slate-100 rounded-2xl p-5 space-y-4">
                    <label className="text-[9px] font-black uppercase tracking-widest text-[#0F182C] block">
                      Quantas fotos deseja gerar?
                    </label>
                    <div className="flex items-center gap-4">
                      <Button
                        variant="outline"
                        onClick={() => setRechargeParams(p => ({ ...p, quantity: Math.max(1, p.quantity - 1) }))}
                        className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-600 flex items-center justify-center font-black text-xl hover:border-[#0F182C] active:scale-95 transition-all p-0"
                      >
                        -
                      </Button>
                      <div className="flex-1 text-center font-black text-3xl text-[#0F182C]">
                        {rechargeParams.quantity}
                      </div>
                      <Button
                        variant="outline"
                        onClick={() => setRechargeParams(p => ({ ...p, quantity: p.quantity + 1 }))}
                        className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-600 flex items-center justify-center font-black text-xl hover:border-[#0F182C] active:scale-95 transition-all p-0"
                      >
                        +
                      </Button>
                    </div>
                    <div className="flex justify-between items-center text-xs font-bold pt-2 border-t border-slate-200/50">
                      <span className="text-slate-400 uppercase tracking-widest">Total:</span>
                      <span className="text-blue-600 text-base">R$ {(rechargeParams.quantity * 5).toFixed(2).replace('.', ',')}</span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        onClick={() => setRechargeParams({ ...rechargeParams, method: 'PIX' })}
                        className={cn("py-3 rounded-xl border-2 font-black uppercase tracking-widest text-[9px] transition-all flex flex-col items-center gap-1", rechargeParams.method === 'PIX' ? "border-[#0F182C] bg-[#0F182C] text-white shadow-lg" : "border-slate-100 bg-white text-slate-500 hover:border-slate-200")}
                      >
                        PIX
                      </button>
                      <button
                        onClick={() => setRechargeParams({ ...rechargeParams, method: 'CREDIT_CARD' })}
                        className={cn("py-3 rounded-xl border-2 font-black uppercase tracking-widest text-[9px] transition-all flex flex-col items-center gap-1", rechargeParams.method === 'CREDIT_CARD' ? "border-[#0F182C] bg-[#0F182C] text-white shadow-lg" : "border-slate-100 bg-white text-slate-500 hover:border-slate-200")}
                      >
                        Cartão
                      </button>
                    </div>

                    {rechargeParams.method === 'CREDIT_CARD' && (
                      <div className="grid grid-cols-2 gap-3 animate-in fade-in slide-in-from-top-2 duration-300">
                        <div className="col-span-2 space-y-1">
                          <label className="text-[8px] font-black uppercase text-slate-400 px-1">Número do Cartão</label>
                          <input
                            type="text"
                            placeholder="0000 0000 0000 0000"
                            className="w-full p-3 rounded-xl border border-slate-200 text-[10px] font-black uppercase tracking-widest focus:border-[#0F182C] outline-none transition-all bg-slate-50/50"
                            value={cardData.number}
                            onChange={(e) => setCardData({ ...cardData, number: formatCardNumber(e.target.value) })}
                          />
                        </div>
                        <div className="col-span-2 space-y-1">
                          <label className="text-[8px] font-black uppercase text-slate-400 px-1">Nome no Cartão</label>
                          <input
                            type="text"
                            placeholder="JOAO A SILVA"
                            className="w-full p-3 rounded-xl border border-slate-200 text-[10px] font-black uppercase tracking-widest focus:border-[#0F182C] outline-none transition-all bg-slate-50/50"
                            value={cardData.name}
                            onChange={(e) => setCardData({ ...cardData, name: formatName(e.target.value) })}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[8px] font-black uppercase text-slate-400 px-1">Expiração</label>
                          <input
                            type="text"
                            placeholder="MM/AA"
                            className="w-full p-3 rounded-xl border border-slate-200 text-[10px] font-black uppercase tracking-widest focus:border-[#0F182C] outline-none transition-all bg-slate-50/50"
                            value={cardData.expiry}
                            onChange={(e) => setCardData({ ...cardData, expiry: formatExpiry(e.target.value) })}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[8px] font-black uppercase text-slate-400 px-1">CVV</label>
                          <input
                            type="text"
                            placeholder="000"
                            className="w-full p-3 rounded-xl border border-slate-200 text-[10px] font-black uppercase tracking-widest focus:border-[#0F182C] outline-none transition-all bg-slate-50/50"
                            maxLength={4}
                            value={cardData.cvv}
                            onChange={(e) => setCardData({ ...cardData, cvv: e.target.value.replace(/\D/g, '') })}
                          />
                        </div>
                        <div className="col-span-2 space-y-1">
                          <label className="text-[8px] font-black uppercase text-slate-400 px-1">CPF / CNPJ</label>
                          <input
                            type="text"
                            placeholder="000.000.000-00"
                            className="w-full p-3 rounded-xl border border-slate-200 text-[10px] font-black uppercase tracking-widest focus:border-[#0F182C] outline-none transition-all bg-slate-50/50"
                            value={userCpf}
                            onChange={(e) => setUserCpf(formatCPFCNPJ(e.target.value))}
                          />
                        </div>
                        <div className="col-span-2 space-y-1">
                          <label className="text-[8px] font-black uppercase text-slate-400 px-1">WhatsApp</label>
                          <input
                            type="text"
                            placeholder="(11) 99999-9999"
                            className="w-full p-3 rounded-xl border border-slate-200 text-[10px] font-black uppercase tracking-widest focus:border-[#0F182C] outline-none transition-all bg-slate-50/50"
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(formatPhone(e.target.value))}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {!isProcessingPayment ? (
                    <Button
                      onClick={handleRecharge}
                      disabled={rechargeParams.method === 'CREDIT_CARD' && (!cardData.number || !cardData.name || !cardData.expiry || !cardData.cvv || !userCpf || !phoneNumber)}
                      className="w-full h-12 rounded-xl bg-[#0F182C] text-white font-black uppercase tracking-widest text-[10px] shadow-lg hover:shadow-xl hover:scale-[1.01] active:scale-95 transition-all"
                    >
                      Gerar Pagamento
                    </Button>
                  ) : (
                    <div className="w-full h-12 rounded-xl bg-slate-100 flex items-center justify-center gap-3 animate-pulse">
                      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Processando...</span>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4 animate-in fade-in zoom-in duration-300">
                  <div className="bg-slate-50 rounded-2xl p-4 border-2 border-[#0F182C] space-y-3 text-center relative overflow-hidden">
                    <h3 className="font-black text-[#0F182C] uppercase tracking-tighter text-base">Pague via PIX</h3>

                    <div className="w-40 h-40 mx-auto bg-white p-2 rounded-xl shadow-lg border border-slate-100">
                      <img src={`data:image/png;base64,${pixQrCode.encodedImage}`} alt="QR Code PIX" className="w-full h-full object-contain" />
                    </div>

                    {pixCountdown !== null && (
                      <div className="space-y-1">
                        <p className={`text-xs font-black uppercase tracking-widest ${pixCountdown < 15 ? 'text-red-500 animate-pulse' : 'text-[#0F182C]'}`}>
                          Expira em: {Math.floor(pixCountdown / 60).toString().padStart(2, '0')}:{(pixCountdown % 60).toString().padStart(2, '0')}
                        </p>
                        <p className="text-[8px] text-slate-400 font-bold uppercase tracking-tight">
                          Pague rápido para garantir sua recarga imediata
                        </p>
                      </div>
                    )}

                    <div className="pt-1">
                      <Button
                        onClick={() => { navigator.clipboard.writeText(pixQrCode.payload); toast({ title: "Copiado!", description: "Código PIX copiado." }) }}
                        variant="outline"
                        className="w-full rounded-xl bg-white border border-slate-200 font-bold uppercase tracking-widest text-[9px] h-10 hover:border-[#0F182C]"
                      >
                        <Copy className="w-4 h-4 mr-2" /> Copiar Código
                      </Button>
                    </div>
                  </div>
                  <Button
                    disabled={isProcessingPayment}
                    onClick={async () => {
                      if (!currentPaymentId) return;
                      setIsProcessingPayment(true);
                      try {
                        const res = await apiGet(`/api/asaas/check-payment/${currentPaymentId}`);
                        await fetchCredits();
                        if (res.added || res.processed) {
                          setPixQrCode(null);
                          setShowNoCreditsDialog(false);
                          toast({ title: "Sucesso!", description: "Créditos adicionados com sucesso." });
                        } else {
                          toast({ title: "Aguardando...", description: `Status: ${res.status === 'PENDING' ? 'Pendente' : res.status}. Se já pagou, aguarde 30s.` });
                        }
                      } catch (err) {
                        toast({ title: "Erro", description: "Falha ao verificar pagamento." });
                      } finally {
                        setIsProcessingPayment(false);
                      }
                    }}
                    className="w-full h-11 rounded-xl bg-[#0F182C] text-white hover:bg-black font-black uppercase tracking-widest text-[9px]"
                  >
                    {isProcessingPayment ? <Loader2 className="w-4 h-4 animate-spin" /> : "Já realizei o pagamento"}
                  </Button>
                  <Button variant="ghost" onClick={() => setPixQrCode(null)} className="w-full h-8 text-[9px] font-bold uppercase text-slate-400">Voltar</Button>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={showCpfDialog} onOpenChange={setShowCpfDialog}>
          <DialogContent className="max-w-xs rounded-3xl p-8 bg-white border-none shadow-2xl">
            <div className="space-y-4 text-center">
              <div className="w-16 h-16 bg-blue-50 rounded-[2rem] flex items-center justify-center text-blue-600 mb-2 border border-blue-100 mx-auto">
                <UserPlus className="w-8 h-8" />
              </div>
              <h3 className="font-black text-[#0F182C] uppercase tracking-tighter text-xl">Falta Pouco</h3>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-loose">
                Precisamos do seu CPF apenas para emitir a cobrança segura na instituição financeira.
              </p>

              <div className="pt-2">
                <input
                  type="text"
                  placeholder="000.000.000-00"
                  className="w-full text-center p-4 rounded-xl border-2 border-slate-100 bg-slate-50 font-black text-lg focus:outline-none focus:border-[#0F182C] transition-all"
                  value={userCpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, '').slice(0, 11);
                    setUserCpf(val);
                  }}
                />
              </div>

              <div className="pt-2">
                <Button
                  onClick={() => { setShowCpfDialog(false); handleRecharge(); }}
                  disabled={userCpf.length < 11 || isProcessingPayment}
                  className="w-full h-14 rounded-xl bg-[#0F182C] text-white font-black uppercase tracking-widest text-[11px] shadow-lg hover:shadow-xl hover:scale-[1.02] active:scale-95 transition-all"
                >
                  {isProcessingPayment ? <Loader2 className="w-5 h-5 animate-spin" /> : "Prosseguir Pagamento"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={showRetryConfirm} onOpenChange={setShowRetryConfirm}>
          <DialogContent className="max-w-xs rounded-3xl p-8 bg-white border-none shadow-2xl">
            <div className="space-y-4 text-center">
              <div className="w-16 h-16 bg-blue-50 rounded-[2rem] flex items-center justify-center text-blue-600 mb-2 border border-blue-100 mx-auto">
                <RefreshCw className="w-8 h-8" />
              </div>
              <h3 className="font-black text-[#0F182C] uppercase tracking-tighter text-xl">Gerar Novamente?</h3>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-loose">
                Esta foto não foi gerada anteriormente, por isso não houve cobrança. <br/>
                <span className="text-blue-600">Custo: 200 Créditos</span> (Valor normal da foto).
              </p>

              <div className="pt-4 flex flex-col gap-2">
                <Button
                  onClick={() => retryIndex !== null && retrySingleImage(retryIndex)}
                  className="w-full h-14 rounded-xl bg-[#0F182C] text-white font-black uppercase tracking-widest text-[11px] shadow-lg hover:shadow-xl transition-all"
                >
                  Confirmar e Gerar
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setShowRetryConfirm(false)}
                  className="w-full h-10 text-[10px] font-bold uppercase text-slate-400"
                >
                  Agora não
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {activeStep === 2 && (
          <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in slide-in-from-top-4 duration-700">
            <Button variant="ghost" onClick={() => { setActiveStep(1); setOriginalImage(null); setBgType(null); }} className="flex items-center gap-2 text-slate-400 font-black uppercase text-[10px] tracking-widest hover:text-[#0F182C] group"><div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center group-hover:bg-primary group-hover:text-white transition-all">←</div>Voltar para Opções</Button>

            {(() => {
              const hasConfig = ["virtual", "beautify", "static_background", "text_removal", "edit", "ghost", "ai_background", "converting"].includes(mode);
              return (
                <div className={cn("grid gap-8 items-stretch", hasConfig ? "grid-cols-1 lg:grid-cols-[1fr_450px]" : "max-w-md mx-auto grid-cols-1")}>
                  <div className="flex flex-col h-full space-y-6">
                    <div className="bg-white p-6 rounded-[3rem] shadow-[0_40px_80px_-15px_rgba(15,24,44,0.1)] border border-slate-50 relative overflow-hidden group flex-1 flex flex-col">
                      {/* Título Removido do Float */}
                      {!hasConfig && (
                        <button
                          onClick={() => setShowHelpDialog(true)}
                          className="absolute top-8 left-8 z-10 w-10 h-10 bg-white/90 backdrop-blur-md rounded-2xl shadow-xl flex items-center justify-center text-blue-600 hover:bg-primary hover:text-white transition-all active:scale-90"
                        >
                          <HelpCircle className="w-5 h-5" />
                        </button>
                      )}
                      <div className={cn("relative w-full bg-slate-50 rounded-[2.5rem] overflow-hidden border border-slate-100/50 flex-1 flex items-center justify-center", !hasConfig ? "aspect-square" : "min-h-[450px]")}>
                        {!originalImage ? (
                          <div onClick={() => fileInputRef.current?.click()} className="w-full h-full flex flex-col items-center justify-center cursor-pointer hover:bg-white transition-colors group"><div className="p-6 bg-slate-100 rounded-full group-hover:bg-[#0F182C] group-hover:scale-110 transition-all duration-500 shadow-sm"><Upload className="w-10 h-10 text-slate-400 group-hover:text-white" /></div><h3 className="text-sm font-black text-[#0F182C] mt-6 tracking-tight uppercase">Upload da Foto</h3><p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Arraste ou clique para selecionar</p><input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*" /></div>
                        ) : (
                          <><img src={originalImage} className="w-full h-full object-contain" alt="Preview Original" /><button onClick={() => { setOriginalImage(null); setBgType(null); }} className="absolute top-6 right-6 w-10 h-10 bg-white/90 backdrop-blur-md text-red-500 rounded-2xl shadow-xl flex items-center justify-center hover:bg-red-500 hover:text-white transition-all active:scale-90 outline-none"><X className="w-5 h-5" /></button><div className="absolute inset-x-0 bottom-6 text-center"><span className="bg-black/40 backdrop-blur-md text-[8px] font-black text-white px-4 py-1.5 rounded-full uppercase tracking-[3px] border border-white/20">Foto Atual</span></div></>
                        )}
                      </div>
                      {originalImage && (<Button onClick={handleGenerate} disabled={loading} className={cn("w-full h-16 mt-8 rounded-2xl text-white font-black uppercase tracking-[3px] shadow-xl active:scale-95 transition-all group relative overflow-hidden", loading ? "bg-slate-800" : "bg-[#0F182C] hover:bg-primary")}>{loading ? (<div className="flex items-center gap-3"><Loader2 className="w-5 h-5 animate-spin" /><span>PROCESSANDO...</span></div>) : (<><Sparkles className="w-5 h-5 mr-3" /><span>INICIAR PRODUÇÃO</span></>)}</Button>)}
                    </div>
                    <div className="px-8 text-center text-[9px] font-bold text-slate-400 uppercase tracking-[2px]">Sua foto será enviada para o nosso núcleo de IA para processamento profissional.</div>
                  </div>

                  {hasConfig && (
                    <div className="flex flex-col h-full"><div className="bg-white rounded-[3rem] p-8 lg:p-10 shadow-[0_40px_80px_-15px_rgba(15,24,44,0.1)] border border-slate-50 flex-1 flex flex-col">
                      <header className="mb-10 flex items-start justify-between">
                        <div>
                          <h2 className="text-[10px] font-black uppercase tracking-[6px] text-blue-600 mb-2">Setup Profissional</h2>
                          <h3 className="text-xl font-bold text-[#0F182C] flex items-center gap-3">Estúdio de Estilo<div className="px-2 py-1 bg-[#0F182C] rounded-md text-[8px] font-black text-white uppercase tracking-widest leading-none">{aiTools.find(t => t.id === mode)?.label || mode}</div></h3>
                        </div>
                        <button
                          onClick={() => setShowHelpDialog(true)}
                          className="w-10 h-10 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-400 hover:bg-primary hover:text-white transition-all active:scale-90"
                        >
                          <HelpCircle className="w-5 h-5" />
                        </button>
                      </header>
                      <div className="space-y-10 flex-1">
                        {mode === "virtual" && (
                          <div className="space-y-8 animate-in fade-in duration-500">
                            <section className="space-y-4">
                              <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">1. Escolha o Modelo</label>
                              <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide -mx-2 px-2 snap-x">
                                {allModels.map(m => (
                                  <div key={m.id} onClick={() => setVirtualModel({ ...virtualModel, model: m.id })} className={cn("flex-shrink-0 w-24 h-36 rounded-2xl overflow-hidden cursor-pointer snap-start border-2 transition-all relative block group/card shadow-sm", virtualModel.model === m.id ? "border-blue-600 ring-4 ring-blue-50" : "border-white opacity-40 hover:opacity-100 grayscale hover:grayscale-0")}>
                                    <SmartImage src={m.img} alt={m.label} />
                                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 p-2 text-center"><span className="text-white text-[8px] font-black uppercase">{m.label}</span></div>
                                  </div>
                                ))}
                              </div>
                            </section>
                            <section className="space-y-4">
                              <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">2. Poses & Estilo</label>
                              <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide -mx-2 px-2 snap-x">
                                {allPoses.map(p => (
                                  <div key={p.id} onClick={() => setVirtualModel({ ...virtualModel, pose: p.id })} className={cn("flex-shrink-0 w-20 h-20 rounded-2xl overflow-hidden cursor-pointer snap-start border-2 transition-all relative group shadow-sm", virtualModel.pose === p.id ? "border-blue-600 ring-4 ring-blue-50" : "border-white opacity-40 hover:opacity-100")}>
                                    <SmartImage src={p.img} alt={p.label} />
                                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 p-2 text-center"><span className="text-white text-[8px] font-black uppercase tracking-tighter">{p.label}</span></div>
                                  </div>
                                ))}
                              </div>
                            </section>
                            <section className="space-y-4">
                              <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">3. Ambiente & Cenário</label>
                              <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide -mx-2 px-2 snap-x">
                                {allScenes.map(c => (
                                  <div key={c.id} onClick={() => setVirtualModel({ ...virtualModel, scene: c.id })} className={cn("flex-shrink-0 w-40 h-24 rounded-2xl overflow-hidden cursor-pointer snap-start border-2 transition-all relative group shadow-sm", virtualModel.scene === c.id ? "border-blue-600 ring-4 ring-blue-50" : "border-white opacity-40 hover:opacity-100")}>
                                    <SmartImage src={c.img} alt={c.label} />
                                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 p-2 text-center"><span className="text-white text-[9px] font-black uppercase tracking-widest">{c.label}</span></div>
                                  </div>
                                ))}
                              </div>
                            </section>
                          </div>
                        )}
                        {mode === "beautify" && (
                          <div className="space-y-6 animate-in fade-in duration-500">
                            <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Inteligência de Cor</label>
                            <div className="grid grid-cols-1 gap-4">{[{ id: "ai.auto", l: "RECURSO AUTOMÁTICO", d: "A IA identifica seu produto" }, { id: "ai.food", l: "PRODUÇÃO GASTRONÔMICA", d: "Foco em alimentos e texturas" }, { id: "ai.car", l: "AUTOMOTIVO PREMIUM", d: "Foco em carrocerias e brilho" }].map(opt => (<div key={opt.id} onClick={() => setBeautifyMode(opt.id as any)} className={cn("p-6 rounded-2xl border-2 cursor-pointer transition-all flex flex-col gap-1 relative overflow-hidden group/opt", beautifyMode === opt.id ? "border-blue-600 bg-blue-50 shadow-sm" : "border-slate-50 bg-white hover:border-slate-200")}><span className={cn("font-black text-[11px] tracking-widest", beautifyMode === opt.id ? "text-blue-600" : "text-slate-500")}>{opt.l}</span><span className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter opacity-70">{opt.d}</span>{beautifyMode === opt.id && <div className="absolute top-4 right-4 w-2 h-2 bg-primary rounded-full animate-pulse" />}</div>))}</div>
                          </div>
                        )}
                        {mode === "static_background" && (
                          <div className="space-y-10 animate-in fade-in duration-500">
                            <section className="space-y-6"><label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Tipo do Fundo</label><div className="grid grid-cols-2 gap-4"><div onClick={() => setBgType("color")} className={cn("group cursor-pointer p-6 rounded-[2rem] border-2 transition-all flex flex-col items-center gap-4 text-center", bgType === "color" ? "border-blue-600 bg-blue-50" : "border-slate-50 bg-white")}><div className="w-10 h-10 rounded-full bg-gradient-to-br from-red-400 via-emerald-400 to-amber-400" /><span className="text-[9px] font-black uppercase tracking-[2px]">Cor Sólida</span></div><div onClick={() => setBgType("image")} className={cn("group cursor-pointer p-6 rounded-[2rem] border-2 transition-all flex flex-col items-center gap-4 text-center", bgType === "image" ? "border-blue-600 bg-blue-50" : "border-slate-50 bg-white")}><div className={cn("w-10 h-10 rounded-2xl flex items-center justify-center", bgType === "image" ? "bg-primary" : "bg-slate-100")}><ImageIcon className={cn("w-5 h-5", bgType === "image" ? "text-white" : "text-slate-300")} /></div><span className="text-[9px] font-black uppercase tracking-[2px]">Customizada</span></div></div></section>
                            {bgType === "color" && (<section className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-500"><label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Selecione a Paleta</label><div className="flex flex-wrap gap-2.5">{["#FFFFFF", "#F8F9FA", "#F0F0F0", "#E0E0E0", "#999999", "#333333", "#0F182C", "#FF4F58", "#00C389", "#1E90FF", "#FFB100", "#FF00FF"].map(c => (<button key={c} onClick={() => setBackgroundColor(c)} className={cn("w-9 h-9 rounded-xl border-2 transition-all hover:scale-110", backgroundColor === c ? "border-blue-600 scale-110 shadow-lg" : "border-white shadow-sm")} style={{ backgroundColor: c }} />))}<div className="relative"><input type="color" value={backgroundColor} onChange={(e) => setBackgroundColor(e.target.value)} className="w-9 h-9 rounded-xl opacity-0 absolute inset-0 cursor-pointer z-10" /><div className="w-9 h-9 rounded-xl border-2 border-slate-100 flex items-center justify-center bg-gradient-to-br from-red-400 via-green-400 to-blue-400"><Sparkles className="w-4 h-4 text-white mix-blend-overlay" /></div></div></div></section>)}
                            {bgType === "image" && (<section className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-500"><label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Upload do Cenário</label><div onClick={() => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = async (e: any) => { const f = e.target.files?.[0]; if (f) { setLoading(true); try { const o = await processImage(f); setBackgroundImage(o); } catch (err) { toast({ title: "ERRO", variant: "destructive" }); } finally { setLoading(false); } } }; i.click(); }} className={cn("w-full h-32 border-4 border-dashed rounded-[2rem] flex flex-col items-center justify-center cursor-pointer transition-all overflow-hidden relative group/bg", backgroundImage ? "border-blue-600 bg-blue-50/20" : "border-slate-50 bg-slate-50/30")}>{backgroundImage ? (<><img src={backgroundImage} className="w-full h-full object-cover" /><div className="absolute inset-0 bg-black/50 opacity-0 group-hover/bg:opacity-100 transition-opacity flex items-center justify-center"><span className="text-white text-[8px] font-black uppercase tracking-widest">Alterar Cenário</span></div></>) : (<><Upload className="w-5 h-5 text-slate-300 mb-2" /><span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Selecionar Foto</span></>)}</div></section>)}
                            <section className="bg-blue-50/50 p-6 rounded-[2rem] border border-blue-100/50 flex items-start gap-4 shadow-sm"><Check className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" /><div className="space-y-1 text-left"><p className="text-[10px] font-black uppercase tracking-[2px] text-blue-600">Sombra Realista Integrada</p><p className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter leading-snug">Motor <span className="text-blue-600 font-black">ai.soft</span> ativado para profundidade.</p></div></section>
                          </div>
                        )}
                        {mode === "text_removal" && (
                          <div className="space-y-6 animate-in fade-in duration-500">
                            <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400">Tipo de Texto para Remover</label>
                            <div className="grid grid-cols-1 gap-4">{[{ id: "ai.artificial", l: "CONTEÚDO DIGITAL", d: "Marcas d'água e logotipos" }, { id: "ai.natural", l: "ELEMENTOS REAIS", d: "Placas e letreiros físicos" }, { id: "ai.all", l: "LIMPEZA COMPLETA", d: "Remove todos os textos" }].map(opt => (<div key={opt.id} onClick={() => setTextRemovalMode(opt.id as any)} className={cn("p-6 rounded-2xl border-2 cursor-pointer transition-all flex flex-col gap-1 relative overflow-hidden group/opt", textRemovalMode === opt.id ? "border-blue-600 bg-blue-50 shadow-sm" : "border-slate-50 bg-white hover:border-slate-200")}><span className={cn("font-black text-[11px] tracking-widest", textRemovalMode === opt.id ? "text-blue-600" : "text-slate-500")}>{opt.l}</span><span className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter opacity-70">{opt.d}</span>{textRemovalMode === opt.id && <div className="absolute top-4 right-4 w-2 h-2 bg-primary rounded-full animate-pulse" />}</div>))}</div>
                          </div>
                        )}
                        {mode === "converting" && (
                          <div className="space-y-4 animate-in fade-in duration-500 max-w-sm mx-auto">
                            <div className="space-y-2 text-center">
                              <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-1 mb-2 block">Título do Anúncio</label>
                              <Input
                                value={productTitle}
                                onChange={(e) => setProductTitle(e.target.value)}
                                placeholder="Ex: iPhone 15 Pro Max 256GB"
                                className="h-12 rounded-2xl border-2 border-slate-100 focus:border-blue-600 transition-all font-bold px-5 text-center"
                              />
                            </div>
                            <div className="space-y-2 text-center">
                              <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-1 mb-2 block">Descrição / Benefícios</label>
                              <textarea
                                value={productDescription}
                                onChange={(e) => setProductDescription(e.target.value)}
                                placeholder="Fale sobre diferenciais e vantagens..."
                                className="w-full h-24 p-5 rounded-2xl border-2 border-slate-100 focus:border-blue-600 transition-all font-bold text-sm resize-none scrollbar-hide text-center"
                              />
                            </div>
                            <div className="pt-2">
                              <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-1 mb-3 block text-center">Posição das Copys</label>
                              <div className="flex gap-2 p-1 bg-slate-50 rounded-2xl border border-slate-100/50 max-w-[200px] mx-auto">
                                <button onClick={() => setCopyPosition("right")} className={cn("flex-1 h-9 rounded-xl text-[10px] font-black uppercase transition-all", copyPosition === "right" ? "bg-white shadow-sm text-blue-600 border border-slate-100" : "text-slate-400 hover:text-slate-600")}>Direita</button>
                                <button onClick={() => setCopyPosition("left")} className={cn("flex-1 h-9 rounded-xl text-[10px] font-black uppercase transition-all", copyPosition === "left" ? "bg-white shadow-sm text-blue-600 border border-slate-100" : "text-slate-400 hover:text-slate-600")}>Esquerda</button>
                              </div>
                            </div>
                            <p className="text-[9px] text-slate-400 font-medium leading-relaxed italic text-center pt-2">
                              * Serão geradas 6 fotos estratégicas com copies inteligentes geradas por IA. Custo: 1.200 créditos.
                            </p>
                          </div>
                        )}
                        {(mode === "edit" || mode === "ghost" || mode === "ai_background") && (
                          <div className="space-y-6 animate-in fade-in duration-500">
                            <div className="flex flex-col items-center text-center gap-2"><label className="text-[10px] font-black uppercase tracking-[4px] text-slate-400">Instruções para o Estúdio IA</label></div>
                            <Textarea value={mode === "ghost" ? ghostPrompt : prompt} onChange={(e) => mode === "ghost" ? setGhostPrompt(e.target.value) : setPrompt(e.target.value)} placeholder="Instruções específicas para a IA..." className="min-h-32 rounded-[2rem] border-slate-100 bg-slate-50/50 p-6 text-center text-sm font-bold resize-none" />
                            {mode === "edit" && (
                              <div className="space-y-3 pt-4">
                                <label className="text-[10px] font-black uppercase tracking-[3px] text-slate-400 block text-center mb-2">Exemplos de Referência</label>
                                {editPromptExamples.map((ex, i) => (
                                  <div key={i} className="bg-slate-50 border border-slate-100/50 rounded-2xl overflow-hidden transition-all">
                                    <button onClick={() => setOpenExampleIndex(openExampleIndex === i ? null : i)} className="w-full px-5 py-4 flex items-center justify-between hover:bg-slate-100/50 transition-colors"><span className="text-[11px] font-black text-slate-700 uppercase tracking-tight">{ex.title}</span><ChevronDown className={cn("w-4 h-4 text-slate-400 transition-transform", openExampleIndex === i && "rotate-180")} /></button>
                                    {openExampleIndex === i && (<div className="px-5 pb-5 animate-in fade-in slide-in-from-top-2 duration-300"><div className="bg-white p-4 rounded-xl border border-slate-100 relative group/prompt"><p className="text-[10px] font-medium text-slate-500 leading-relaxed text-left pr-8">{ex.prompt}</p><button onClick={() => { navigator.clipboard.writeText(ex.prompt); toast({ title: "Copiado!", description: "Prompt pronto para colar." }); }} className="absolute top-3 right-3 p-1.5 bg-slate-50 text-blue-600 rounded-lg opacity-0 group-hover/prompt:opacity-100 transition-opacity hover:bg-[#0F182C] hover:text-white"><Copy className="w-3.5 h-3.5" /></button></div></div>)}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div></div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {activeStep === 3 && (
          <div className="max-w-5xl mx-auto space-y-8 animate-in zoom-in-95 duration-700">
            <div className="flex items-center justify-between">
              <Button variant="ghost" onClick={() => { setProcessedImage(null); setOriginalImage(null); setActiveStep(1); }} className="flex items-center gap-2 text-slate-400 font-black uppercase text-[10px] tracking-widest hover:text-[#0F182C] group"><div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center group-hover:bg-primary group-hover:text-white transition-all">←</div>Voltar</Button>
            </div>

            <div className="bg-white p-8 rounded-[3rem] shadow-[0_40px_80px_-15px_rgba(15,24,44,0.15)] border-b-[12px] border-slate-100 relative group">
              <div className="grid grid-cols-2 gap-4 md:gap-8 items-center">
                <div className="relative aspect-square overflow-hidden rounded-[2.5rem] bg-slate-50 border border-slate-100/50">
                  <img src={originalImage || ''} className="w-full h-full object-contain" alt="Original" />
                  <div className="absolute top-4 left-4 bg-black/40 backdrop-blur-md px-4 py-1.5 rounded-full text-[10px] font-black text-white uppercase border border-white/20">ANTES</div>
                </div>

                <div className="relative aspect-square overflow-hidden rounded-[2.5rem] bg-white border border-slate-50 ring-8 ring-blue-50/50">
                  <img src={generatedImages[currentResultIndex] || processedImage || ''} className="w-full h-full object-contain" alt="Resultado Final" />
                  <div className="absolute top-4 left-4 bg-primary/60 backdrop-blur-md px-4 py-1.5 rounded-full text-[10px] font-black text-white uppercase border border-white/20 z-10">DEPOIS</div>
                </div>
              </div>

              {generatedImages.length > 1 && (
                <div className="mt-12 border-t border-slate-100/50 pt-10">
                  <div className="flex flex-col items-center mb-8">
                    <h4 className="text-[10px] font-black uppercase tracking-[6px] text-slate-400 mb-2">Kit de Alta Conversão</h4>
                    <p className="text-[9px] font-bold text-blue-600 uppercase tracking-widest">{generatedImages.filter(img => img !== null).length} de 6 Fotos Geradas</p>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-4">
                    {generatedImages.map((img, i) => (
                      <div
                        key={i}
                        onClick={() => {
                          if (img) {
                            setCurrentResultIndex(i);
                          } else {
                            setRetryIndex(i);
                            setShowRetryConfirm(true);
                          }
                        }}
                        className={cn(
                          "aspect-square rounded-[1.5rem] overflow-hidden cursor-pointer border-2 transition-all relative group shadow-sm hover:scale-105 flex flex-col items-center justify-center",
                          currentResultIndex === i ? "border-blue-600 ring-8 ring-blue-50/50" : "border-white opacity-50 hover:opacity-100 grayscale hover:grayscale-0",
                          !img && "bg-slate-100 border-dashed border-slate-300 opacity-100 grayscale-0"
                        )}
                      >
                         {img && img !== "FAILED" ? (
                          <SmartImage src={img} alt={`Resultado ${i + 1}`} />
                        ) : (
                          <div className="flex flex-col items-center gap-2 text-slate-400">
                             {img === "FAILED" ? (
                               <><TriangleAlert className="w-5 h-5 text-red-400" /><span className="text-[8px] font-black uppercase text-red-500">Falhou</span></>
                             ) : (
                               <><Loader2 className="w-6 h-6 animate-spin text-blue-600" /><span className="text-[8px] font-black uppercase text-blue-600">Gerando...</span></>
                             )}
                          </div>
                        )}
                        <div className="absolute top-2 right-2 bg-white rounded-full w-5 h-5 flex items-center justify-center shadow-lg transform scale-0 group-hover:scale-100 transition-transform">
                          <span className="text-[8px] font-black text-blue-600">{i + 1}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-center mt-12">
                <Button
                  variant="outline"
                  className="h-20 px-16 rounded-[2rem] border-2 border-slate-100 font-black uppercase text-[14px] tracking-[6px] hover:bg-slate-50 hover:border-blue-600 transition-all shadow-2xl active:scale-95 flex items-center gap-4 group"
                  onClick={() => { const l = document.createElement('a'); l.href = generatedImages[currentResultIndex] || processedImage!; l.download = `MM_Estudio_Pro_Kit_${currentResultIndex + 1}.png`; l.click(); }}
                >
                  <Upload className="w-6 h-6 rotate-180 group-hover:-translate-y-1 transition-transform" />
                  Download da Imagem
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <Dialog open={showHistoryModal} onOpenChange={setShowHistoryModal}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col p-0 rounded-[2.5rem] bg-white border-none shadow-2xl">
          <div className="p-8 border-b border-slate-50 flex items-center justify-between bg-slate-50/50">
            <div>
              <h2 className="text-xl font-black uppercase tracking-tight text-[#0F182C] flex items-center gap-3">
                <FolderClosed className="w-6 h-6 text-blue-600" />
                Minha Galeria
              </h2>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Histórico de gerações profissionais</p>
            </div>
            <Button variant="ghost" onClick={() => setShowHistoryModal(false)}></Button>
          </div>

          <div className="flex-1 overflow-y-auto p-8 scrollbar-hide">
            {history.length === 0 && !historyLoading ? (
              <div className="h-64 flex flex-col items-center justify-center text-center space-y-4">
                <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center">
                  <Camera className="w-8 h-8 text-slate-200" />
                </div>
                <p className="text-xs font-black uppercase tracking-widest text-slate-300">Nenhuma imagem gerada ainda</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                {history.map((item, i) => (
                  <div key={item.id} className="group relative aspect-square rounded-3xl overflow-hidden bg-slate-50 border border-slate-100 hover:shadow-xl hover:shadow-blue-600/10 transition-all hover:-translate-y-1">
                    <img src={item.image_url} className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" alt="Geração" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-4">
                      <p className="text-[8px] font-black text-white uppercase tracking-widest mb-1 truncate">{item.mode}</p>
                      <div className="flex gap-2">
                        <Button
                          onClick={() => window.location.href = `/api/ia/download/${item.id}`}
                          className="h-8 flex-1 bg-white text-[#0F182C] hover:bg-blue-600 hover:text-white font-black text-[8px] uppercase tracking-tighter rounded-lg"
                        >
                          Baixar
                        </Button>
                        <Button
                          onClick={() => window.open(`/assets/${item.id}`, '_blank')}
                          className="h-8 w-8 bg-white/20 backdrop-blur-md text-white hover:bg-white hover:text-[#0F182C] rounded-lg p-0"
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}

                {historyLoading && Array.from({ length: 4 }).map((_, i) => (
                  <div key={`sk-${i}`} className="aspect-square rounded-3xl bg-slate-100 animate-pulse border border-slate-50 flex flex-col items-center justify-center gap-2">
                    <Loader2 className="w-5 h-5 text-slate-200 animate-spin" />
                  </div>
                ))}
              </div>
            )}

            {hasMoreHistory && !historyLoading && (
              <div className="mt-12 flex justify-center">
                <Button
                  onClick={() => fetchHistory()}
                  variant="outline"
                  className="px-10 h-12 rounded-2xl border-2 border-slate-100 font-black uppercase text-[10px] tracking-widest hover:border-blue-600 hover:text-blue-600 transition-all"
                >
                  Carregar mais imagens
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
