import type { ReactNode } from "react";

import type { Role } from "../api/types";

/** Partie du menu où la page apparaît. */
export type Groupe = "Mon espace" | "Équipe" | "Gestion RH";

/** Une page de l'application. */
export type PageRoute = {
  chemin: string;
  titre: string;
  element: ReactNode;
  /** Rôles autorisés. Le backend contrôle toujours les droits : ceci règle seulement l'affichage. */
  roles: Role[];
  /** Sans groupe, la page n'est pas dans le menu. */
  groupe?: Groupe;
  /** true pour une page visible avec ou sans connexion. */
  publique?: boolean;
};
