import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/supabase/vite";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  // The MCP bundler in mcp-js 2.3 treats Windows absolute paths as npm imports.
  // Keep the committed Deno bundle intact on Windows; Linux builds regenerate it.
  plugins: [react(), mode === "development" && componentTagger(), process.platform !== "win32" && mcpPlugin()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  worker: { format: "es" },
  build: {
    target: "es2020",
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom", "react-router-dom"],
          "vendor-query": ["@tanstack/react-query"],
          // Absence checks must be ready before a scheduling action, rather
          // than living in another hashed asset requested after a deployment.
          "vendor-supabase": ["@supabase/supabase-js", "./src/lib/faltasUtils.ts"],
          "vendor-ui": ["framer-motion", "sonner"],
          "vendor-charts": ["recharts"],
          "vendor-icons": ["lucide-react"],
          "vendor-utils": ["date-fns", "clsx", "tailwind-merge"],
        },
      },
    },
  },
}));
