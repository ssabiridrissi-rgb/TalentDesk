import { useEffect, useRef } from "react";
import { NavLink, Outlet, useLocation } from "react-router";

import { useSession } from "../api/session";
import { ROLES } from "../outils/libelles";
import type { Groupe, PageRoute } from "../routes/types";

const GROUPES: Groupe[] = ["Mon espace", "Équipe", "Gestion RH"];

/** Cadre commun : menu, utilisateur connecté et contenu de la page. */
export function MiseEnPage({ pages }: Readonly<{ pages: PageRoute[] }>) {
  const { utilisateur, deconnecter } = useSession();
  const { pathname } = useLocation();
  const contenu = useRef<HTMLElement>(null);
  const precedent = useRef(pathname);

  // Sans rechargement, un lecteur d'écran ne sait pas que la page a changé : on place le curseur sur son titre.
  useEffect(() => {
    if (precedent.current === pathname) return;
    precedent.current = pathname;
    window.scrollTo(0, 0);
    contenu.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="cadre">
      <a className="evitement" href="#contenu">
        Aller au contenu
      </a>
      <header className="barre">
        <strong className="marque">TalentDesk</strong>
        <nav className="menu" aria-label="Menu principal">
          {GROUPES.map((groupe) => {
            const liens = pages.filter((page) => page.groupe === groupe);
            if (!liens.length) return null;
            return (
              <div className="menu-groupe" key={groupe} role="group" aria-label={groupe}>
                <span className="menu-titre" aria-hidden="true">
                  {groupe}
                </span>
                {liens.map((page) => (
                  <NavLink key={page.chemin} to={page.chemin}>
                    {page.titre}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        {utilisateur && (
          <div className="compte">
            <span className="compte-nom">{utilisateur.nom}</span>
            <span className="compte-role">{ROLES[utilisateur.role]}</span>
            <button type="button" onClick={deconnecter}>
              Se déconnecter
            </button>
          </div>
        )}
      </header>
      <main className="contenu" id="contenu" ref={contenu} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
