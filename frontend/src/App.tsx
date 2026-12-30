import { Navigate, Route, Routes } from "react-router";

import { useSession } from "./api/session";
import { Chargement, MessageErreur } from "./composants/Etats";
import { MiseEnPage } from "./composants/MiseEnPage";
import { routesIA } from "./routes/routesIA";
import { routesRH } from "./routes/routesRH";

const PAGES = [...routesRH, ...routesIA];

/** Choisit les pages à afficher selon la connexion et le rôle. */
export function App() {
  const { utilisateur, chargement, erreur } = useSession();

  if (chargement) return <Chargement texte="Ouverture de votre session" />;
  if (erreur) return <MessageErreur message={erreur} surReessayer={() => globalThis.location.reload()} />;

  if (!utilisateur) {
    const publiques = PAGES.filter((page) => page.publique);
    return (
      <Routes>
        {publiques.map((page) => (
          <Route key={page.chemin} path={page.chemin} element={page.element} />
        ))}
        <Route path="*" element={publiques.length ? <Navigate to={publiques[0].chemin} replace /> : <PageVide />} />
      </Routes>
    );
  }

  const autorisees = PAGES.filter((page) => !page.publique && page.roles.includes(utilisateur.role));
  return (
    <Routes>
      <Route element={<MiseEnPage pages={autorisees} />}>
        {autorisees.map((page) => (
          <Route key={page.chemin} path={page.chemin} element={page.element} />
        ))}
        <Route path="*" element={autorisees.length ? <Navigate to={autorisees[0].chemin} replace /> : <PageVide />} />
      </Route>
    </Routes>
  );
}

/** Affichée tant que les lots A3 et B4 n'ont pas ajouté leurs pages. */
function PageVide() {
  return (
    <main className="etat">
      <h1>TalentDesk</h1>
      <p>L'interface fonctionne. Aucune page n'est encore disponible.</p>
    </main>
  );
}
