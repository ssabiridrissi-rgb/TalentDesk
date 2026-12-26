import { avecFiltres } from "../../api/client";
import { useLecture } from "../../api/requetes";
import type { DemandeEquipe } from "../../api/types";
import { BadgeStatut } from "../../composants/Demandes";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page } from "../../composants/Page";
import { Tableau } from "../../composants/Tableau";
import { ecrireCourt } from "../../outils/dates";
import { compter, ecrireDates, nommerDemande } from "../../outils/libelles";
import { useFiltresDemandes } from "./Demandes";

/** Suivi RH de toutes les demandes, avec la décision et son auteur. */
export function ToutesDemandes() {
  const { filtres, champs, effacer } = useFiltresDemandes();
  const lecture = useLecture<{ demandes: DemandeEquipe[] }>(avecFiltres("/api/demandes/toutes", filtres));
  return (
    <Page titre="Toutes les demandes" intro="Pour décider d'une demande, ouvrez « Demandes à valider ».">
      {champs}
      <Resultat lecture={lecture}>
        {({ demandes }) =>
          demandes.length ? (
            <>
              <p role="status">{compter(demandes.length, "demande")}</p>
              <Tableau
                legende="Toutes les demandes"
                lignes={demandes}
                cle={(d) => d.id}
                colonnes={[
                  { titre: "Numéro", valeur: (d) => d.numero },
                  { titre: "Employé", valeur: (d) => `${d.employe.nom} (${d.employe.service})` },
                  { titre: "Demande", valeur: nommerDemande },
                  { titre: "Dates", valeur: (d) => ecrireDates(d.type, d.dates) },
                  { titre: "Jours", valeur: (d) => d.nombre_jours || "–", nombre: true },
                  { titre: "Créée le", valeur: (d) => ecrireCourt(d.creee_le) },
                  { titre: "Statut", valeur: (d) => <BadgeStatut statut={d.statut} /> },
                  {
                    titre: "Validateur",
                    valeur: (d) =>
                      d.decision ? `${d.decision.validateur}${d.decision.commentaire ? ` : « ${d.decision.commentaire} »` : ""}` : d.validateur,
                  },
                ]}
              />
            </>
          ) : (
            <EtatVide titre="Aucune demande ne correspond à ces filtres">
              <button type="button" className="bouton bouton-secondaire" onClick={effacer}>
                Effacer les filtres
              </button>
            </EtatVide>
          )
        }
      </Resultat>
    </Page>
  );
}
