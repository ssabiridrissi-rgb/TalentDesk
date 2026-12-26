import { Link, useSearchParams } from "react-router";

import { avecFiltres } from "../../api/client";
import { useLecture } from "../../api/requetes";
import type { Demande } from "../../api/types";
import { ChampListe } from "../../composants/Champ";
import { MesDemandes } from "../../composants/Demandes";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page } from "../../composants/Page";
import { STATUTS, TYPES_DEMANDE } from "../../outils/libelles";

/** Filtres « statut » et « type », gardés dans l'adresse : le bouton Retour du navigateur les retrouve. */
export function useFiltresDemandes() {
  const [parametres, setParametres] = useSearchParams();
  const filtres = { statut: parametres.get("statut") ?? "", type: parametres.get("type") ?? "" };
  const champs = (
    <div className="filtres" role="search" aria-label="Filtrer les demandes">
      <ChampListe
        libelle="Statut"
        vide="Tous les statuts"
        options={STATUTS}
        value={filtres.statut}
        onChange={(e) => setParametres(garderPleins({ ...filtres, statut: e.target.value }), { replace: true })}
      />
      <ChampListe
        libelle="Type"
        vide="Tous les types"
        options={TYPES_DEMANDE}
        value={filtres.type}
        onChange={(e) => setParametres(garderPleins({ ...filtres, type: e.target.value }), { replace: true })}
      />
    </div>
  );
  return { filtres, champs, actifs: Boolean(filtres.statut || filtres.type), effacer: () => setParametres({}, { replace: true }) };
}

const garderPleins = (filtres: Record<string, string>) => Object.fromEntries(Object.entries(filtres).filter(([, valeur]) => valeur));

/** Suivi des demandes de la personne connectée. */
export function Demandes() {
  const { filtres, champs, actifs, effacer } = useFiltresDemandes();
  const lecture = useLecture<{ demandes: Demande[] }>(avecFiltres("/api/demandes", filtres));
  return (
    <Page
      titre="Mes demandes"
      actions={
        <Link className="bouton" to="/demandes/nouvelle">
          Faire une demande
        </Link>
      }
    >
      {champs}
      <Resultat lecture={lecture}>
        {({ demandes }) =>
          demandes.length ? (
            <MesDemandes demandes={demandes} surChangement={lecture.relire} />
          ) : actifs ? (
            <EtatVide titre="Aucune demande ne correspond à ces filtres">
              <button type="button" className="bouton bouton-secondaire" onClick={effacer}>
                Effacer les filtres
              </button>
            </EtatVide>
          ) : (
            <EtatVide titre="Aucune demande pour le moment">
              <p>Vos congés, jours de télétravail, formations et attestations apparaîtront ici.</p>
            </EtatVide>
          )
        }
      </Resultat>
    </Page>
  );
}
