import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Le fichier .env est à la racine du projet. Vite ne montre au navigateur que les variables VITE_.
  envDir: "..",
  // « npm run simulation » : fausses réponses, sans changer le fichier .env.
  define: mode === "simulation" ? { "import.meta.env.VITE_MODE_SIMULATION": JSON.stringify("true") } : {},
  server: {
    port: 5173,
    strictPort: true,
    // Les fausses réponses lisent corpus/regles.json, pour garder une seule source des valeurs.
    fs: { allow: [".", "../corpus"] },
  },
}));
