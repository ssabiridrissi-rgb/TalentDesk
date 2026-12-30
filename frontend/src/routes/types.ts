import type { ReactNode } from "react";

import type { Role } from "../api/types";

/** Une page de l'application. */
export type PageRoute = {
  chemin: string;
  titre: string;
  element: ReactNode;
  /** Rôles autorisés. Le backend contrôle toujours les droits : ceci règle seulement l'affichage. */
  roles: Role[];
  /** Menu où la page apparaît : l'espace de chacun, ou la gestion RH. */
  menu?: "espace" | "gestion";
  /** Adresse du lien dans ce menu. Sans lien, la page garde seulement son menu affiché. */
  lien?: string;
  /** Couleur et image de l'en-tête. Vert par défaut. */
  zone?: "equipe" | "formation" | "gestion";
  /** true pour une page visible avec ou sans connexion. */
  publique?: boolean;
};
