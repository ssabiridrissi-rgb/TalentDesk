import { Link } from "react-router";

import { useLecture } from "../../api/requetes";
import { useUtilisateur } from "../../api/session";
import type { Demande, TableauDeBord as Donnees } from "../../api/types";
import { CarteDemande, MesDemandes } from "../../composants/Demandes";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page, Section } from "../../composants/Page";
import { compter } from "../../outils/libelles";
import { Soldes } from "./Dossier";

/** Première page : l'essentiel du dossier, et ce qui attend une action. */
export function TableauDeBord() {
  const utilisateur = useUtilisateur();
  const lecture = useLecture<Donnees>("/api/tableau-de-bord");
  return (
    <Page
      titre={`Bonjour ${utilisateur.nom.split(" ")[0]}`}
      actions={
        <>
          <Link className="bouton" to="/demandes/nouvelle">
            Faire une demande
          </Link>
          <Link className="bouton bouton-secondaire" to="/assistant">
            Demander à l'assistant
          </Link>
        </>
      }
    >
      <Resultat lecture={lecture}>
        {(donnees) => (
          <>
            {donnees.a_valider > 0 && (
              <p className="carte">
                <Link to="/equipe/demandes">
                  {compter(donnees.a_valider, "demande attend votre décision", "demandes attendent votre décision")}
                </Link>
              </p>
            )}
            <Section titre="Mes congés">
              <Soldes soldes={donnees.soldes} />
            </Section>
            <Section titre="Demandes en cours" actions={<Link to="/demandes">Voir toutes mes demandes</Link>}>
              {donnees.demandes_en_cours.length ? (
                <MesDemandes demandes={donnees.demandes_en_cours} surChangement={lecture.relire} />
              ) : (
                <EtatVide titre="Aucune demande en attente" />
              )}
            </Section>
            <Section titre="Prochaines absences" actions={<Link to="/calendrier">Voir mon calendrier</Link>}>
              <Cartes demandes={donnees.prochaines_absences} vide="Aucune absence prévue" />
            </Section>
            <Section titre="Mes formations" actions={<Link to="/formations">Voir le catalogue</Link>}>
              <Cartes demandes={donnees.formations} vide="Aucune formation demandée" />
            </Section>
          </>
        )}
      </Resultat>
    </Page>
  );
}

function Cartes({ demandes, vide }: Readonly<{ demandes: Demande[]; vide: string }>) {
  if (!demandes.length) return <EtatVide titre={vide} />;
  return (
    <ul className="liste">
      {demandes.map((demande) => (
        <li key={demande.id}>
          <CarteDemande demande={demande} />
        </li>
      ))}
    </ul>
  );
}
