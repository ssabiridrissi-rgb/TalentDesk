import { Navigate, Route, Routes, useLocation } from "react-router";

import { useSession } from "./api/session";
import type { Role } from "./api/types";
import { Chargement, MessageErreur } from "./composants/Etats";
import { MiseEnPage } from "./composants/MiseEnPage";
import { Connexion } from "./pages/rh/Connexion";
import { routeAssistant, routesIA } from "./routes/routesIA";
import { routesEspace, routesRH } from "./routes/routesRH";

/** Toutes les pages, dans l'ordre des menus. */
const PAGES = [...routesEspace, routeAssistant, ...routesRH, ...routesIA];
const PUBLIQUES = PAGES.filter((page) => page.publique);

/** Première page de chaque rôle : ce qu'il vient faire le plus souvent. */
const ACCUEILS: Record<Role, string> = { employe: "/annee", manager: "/equipe", rh: "/gestion/demandes" };

/** Choisit les pages à afficher selon la connexion et le rôle. */
export function App() {
  const { utilisateur, chargement, erreur } = useSession();

  if (chargement) return <Chargement texte="Ouverture de votre session" />;
  if (erreur) return <MessageErreur message={erreur} surReessayer={() => globalThis.location.reload()} />;

  const autorisees = utilisateur ? PAGES.filter((page) => !page.publique && page.roles.includes(utilisateur.role)) : [];
  const accueil = utilisateur ? ACCUEILS[utilisateur.role] : "/connexion";
  return (
    <Routes>
      {PUBLIQUES.map((page) => (
        <Route key={page.chemin} path={page.chemin} element={page.element} />
      ))}
      <Route path="/connexion" element={utilisateur ? <RetourApresConnexion accueil={accueil} /> : <Connexion />} />
      {utilisateur ? (
        <Route element={<MiseEnPage pages={autorisees} />}>
          {autorisees.map((page) => (
            <Route key={page.chemin} path={page.chemin} element={page.element} />
          ))}
          <Route path="*" element={<Navigate to={accueil} replace />} />
        </Route>
      ) : (
        <Route path="*" element={<VersConnexion />} />
      )}
    </Routes>
  );
}

/** Garde l'adresse demandée, pour y revenir après la connexion. */
function VersConnexion() {
  const { pathname, search } = useLocation();
  const { quittee } = useSession();
  if (quittee) return <Navigate to="/connexion" replace />;
  return <Navigate to="/connexion" replace state={{ retour: pathname + search }} />;
}

function RetourApresConnexion({ accueil }: Readonly<{ accueil: string }>) {
  const { state } = useLocation();
  return <Navigate to={state?.retour ?? accueil} replace />;
}
