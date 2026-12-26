import { Assistant } from "../pages/ia/Assistant";
import { ControleIA } from "../pages/ia/ControleIA";
import { Documents } from "../pages/ia/Documents";
import type { PageRoute } from "./types";

/** Écrans IA (lot A3) : assistant, documents et contrôle de l'agent. */
export const routesIA: PageRoute[] = [
  { chemin: "/assistant", titre: "Assistant", element: <Assistant />, roles: ["employe", "manager", "rh"], groupe: "Mon espace" },
  { chemin: "/gestion/documents", titre: "Documents", element: <Documents />, roles: ["rh"], groupe: "Gestion RH" },
  { chemin: "/gestion/assistant", titre: "Contrôle de l'assistant", element: <ControleIA />, roles: ["rh"], groupe: "Gestion RH" },
];
