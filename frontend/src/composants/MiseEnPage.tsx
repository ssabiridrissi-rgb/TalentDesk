import { NavLink, Outlet } from "react-router";

import { useSession, type Role } from "../api/session";
import type { PageRoute } from "../routes/types";

const NOMS_ROLES: Record<Role, string> = {
  employe: "Employé",
  manager: "Manager",
  rh: "Gestionnaire RH",
};

/** Cadre commun : menu, utilisateur connecté et contenu de la page. */
export function MiseEnPage({ pages }: Readonly<{ pages: PageRoute[] }>) {
  const { utilisateur, deconnecter } = useSession();

  return (
    <div className="cadre">
      <header className="barre">
        <strong className="marque">TalentDesk</strong>
        <nav className="menu" aria-label="Menu principal">
          {pages
            .filter((page) => !page.horsMenu)
            .map((page) => (
              <NavLink key={page.chemin} to={page.chemin}>
                {page.titre}
              </NavLink>
            ))}
        </nav>
        {utilisateur && (
          <div className="compte">
            <span className="compte-nom">{utilisateur.nom}</span>
            <span className="compte-role">{NOMS_ROLES[utilisateur.role]}</span>
            <button type="button" onClick={deconnecter}>
              Se déconnecter
            </button>
          </div>
        )}
      </header>
      <main className="contenu">
        <Outlet />
      </main>
    </div>
  );
}
