import type { ReactNode } from "react";

import type { Role } from "../api/session";

/** Une page de l'application. */
export type PageRoute = {
  chemin: string;
  titre: string;
  element: ReactNode;
  /** Rôles autorisés. Le backend contrôle toujours les droits : ceci règle seulement l'affichage. */
  roles: Role[];
  /** true pour une page visible sans connexion, comme /connexion. */
  publique?: boolean;
  /** true pour ne pas montrer la page dans le menu. */
  horsMenu?: boolean;
};
