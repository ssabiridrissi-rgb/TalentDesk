import { useEffect, useRef, useState } from "react";
import { Link, matchPath, NavLink, Outlet, useLocation } from "react-router";

import { useSession } from "../api/session";
import type { PageRoute } from "../routes/types";
import { Marque } from "./Marque";

/** Cadre commun : menu, utilisateur connecté et contenu de la page. */
export function MiseEnPage({ pages }: Readonly<{ pages: PageRoute[] }>) {
  const { utilisateur, deconnecter } = useSession();
  const { pathname } = useLocation();
  const contenu = useRef<HTMLElement>(null);
  const precedent = useRef(pathname);
  const [deplie, setDeplie] = useState(false);

  // Sans rechargement, un lecteur d'écran ne sait pas que la page a changé : on place le curseur sur son titre.
  useEffect(() => {
    if (precedent.current === pathname) return;
    precedent.current = pathname;
    setDeplie(false);
    window.scrollTo(0, 0);
    contenu.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [pathname]);

  // Le RH a deux menus courts : la gestion, et son espace d'employé.
  const page = pages.find((p) => matchPath(p.chemin, pathname));
  const menu = page?.menu ?? "espace";
  const gestion = pages.find((p) => p.menu === "gestion");

  return (
    <div className="cadre" data-zone={page?.zone}>
      <a className="evitement" href="#contenu">
        Aller au contenu
      </a>
      <header className="barre" data-deplie={deplie || undefined}>
        <Marque />
        <button type="button" className="ouvrir-menu" aria-expanded={deplie} aria-controls="menu" onClick={() => setDeplie(!deplie)}>
          {deplie ? "Fermer" : "Menu"}
        </button>
        <div className="menu" id="menu">
          <nav aria-label="Menu principal">
            {pages
              .filter((p) => p.menu === menu && p.lien)
              .map((p) => (
                <NavLink key={p.chemin} to={p.lien!}>
                  {p.titre}
                </NavLink>
              ))}
          </nav>
          {utilisateur && (
            <div className="compte">
              {gestion &&
                (menu === "gestion" ? <Link to="/annee">Mon espace</Link> : <Link to={gestion.lien!}>Gestion RH</Link>)}
              <span className="compte-nom">{utilisateur.nom}</span>
              <button type="button" onClick={deconnecter}>
                Quitter
              </button>
            </div>
          )}
        </div>
      </header>
      <main id="contenu" ref={contenu} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
