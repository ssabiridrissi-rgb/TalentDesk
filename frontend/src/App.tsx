import { Navigate, Route, Routes, useLocation } from "react-router";

import { useSession } from "./api/session";
import { Chargement, MessageErreur } from "./composants/Etats";
import { MiseEnPage } from "./composants/MiseEnPage";
import { Connexion } from "./pages/rh/Connexion";
import { routesIA } from "./routes/routesIA";
import { routesRH } from "./routes/routesRH";

const PAGES = [...routesRH, ...routesIA];
const PUBLIQUES = PAGES.filter((page) => page.publique);

/** Choisit les pages à afficher selon la connexion et le rôle. */
export function App() {
  const { utilisateur, chargement, erreur } = useSession();

  if (chargement) return <Chargement texte="Ouverture de votre session" />;
  if (erreur) return <MessageErreur message={erreur} surReessayer={() => globalThis.location.reload()} />;

  const autorisees = utilisateur ? PAGES.filter((page) => !page.publique && page.roles.includes(utilisateur.role)) : [];
  return (
    <Routes>
      {PUBLIQUES.map((page) => (
        <Route key={page.chemin} path={page.chemin} element={page.element} />
      ))}
      <Route path="/connexion" element={utilisateur ? <RetourApresConnexion /> : <Connexion />} />
      {utilisateur ? (
        <Route element={<MiseEnPage pages={autorisees} />}>
          {autorisees.map((page) => (
            <Route key={page.chemin} path={page.chemin} element={page.element} />
          ))}
          <Route path="*" element={<Navigate to="/tableau-de-bord" replace />} />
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
  return <Navigate to="/connexion" replace state={{ retour: pathname + search }} />;
}

function RetourApresConnexion() {
  const { state } = useLocation();
  return <Navigate to={state?.retour ?? "/tableau-de-bord"} replace />;
}
