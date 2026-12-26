import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Le fichier .env est à la racine du projet. Vite ne montre au navigateur que les variables VITE_.
  envDir: "..",
  server: { port: 5173, strictPort: true },
});
