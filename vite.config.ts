import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiUrl = env.VITE_API_URL_TI || env.VITE_API_URL || "";

  return {
    // Na branch da TI, VITE_API_URL_TI tem prioridade. O alias abaixo também
    // cobre telas legadas que ainda leem import.meta.env.VITE_API_URL diretamente.
    define: {
      "import.meta.env.VITE_API_URL": JSON.stringify(apiUrl),
    },
    server: {
      port: 8080,
      allowedHosts: true, // Libera o acesso pelo ngrok
      proxy: {
        // Toda requisição que começar com /api no front será enviada para a porta 3000
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true,
        }
      }
    },
    plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom', 'react-router-dom'],
            ui: ['@radix-ui/react-dialog', '@radix-ui/react-slot', '@radix-ui/react-label', 'lucide-react', 'class-variance-authority', 'clsx', 'tailwind-merge'],
            utils: ['date-fns'],
          },
        },
      },
      chunkSizeWarningLimit: 1000, // Aumenta o limite para evitar avisos desnecessários em chunks de vendor
    },
  };
});
