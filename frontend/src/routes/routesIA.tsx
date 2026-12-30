import { Assistant } from "../pages/ia/Assistant";
import { ControleIA } from "../pages/ia/ControleIA";
import { Documents } from "../pages/ia/Documents";
import type { PageRoute } from "./types";

/** Écrans IA (lot A3) : l'assistant pour tous, les documents et le contrôle de l'agent pour le RH. */
export const routeAssistant: PageRoute = {
  chemin: "/assistant",
  lien: "/assistant",
  titre: "Assistant",
  element: <Assistant />,
  roles: ["employe", "manager", "rh"],
  menu: "espace",
};

export const routesIA: PageRoute[] = [
  { chemin: "/gestion/documents", lien: "/gestion/documents", titre: "Documents", element: <Documents />, roles: ["rh"], menu: "gestion", zone: "gestion" },
  { chemin: "/gestion/assistant", lien: "/gestion/assistant", titre: "Contrôle de l'IA", element: <ControleIA />, roles: ["rh"], menu: "gestion" },
];
