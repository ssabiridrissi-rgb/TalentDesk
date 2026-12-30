import { useState } from "react";

import { api } from "../../api/client";
import { useLecture } from "../../api/requetes";
import type { DemandeEquipe } from "../../api/types";
import { useAnnonce } from "../../composants/Annonces";
import { ChampLong, montrerPremiereErreur } from "../../composants/Champ";
import { CarteDemande } from "../../composants/Demandes";
import { Confirmation } from "../../composants/Dialogue";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page, Section } from "../../composants/Page";
import { compter, ecrireDates, nommerDemande, STATUTS, TYPES_DEMANDE } from "../../outils/libelles";
import { avecCles } from "../../outils/listes";

type Choix = { demande: DemandeEquipe; decision: "validee" | "refusee" };

/** Demandes à valider, puis celles déjà décidées. */
export function EspaceManager() {
  const lecture = useLecture<{ demandes: DemandeEquipe[] }>("/api/equipe/demandes");
  const [choix, setChoix] = useState<Choix | null>(null);
  return (
    <Page titre="Demandes à valider" intro="Vérifiez qui est déjà absent avant de décider. Un refus demande une explication.">
      <Resultat lecture={lecture}>
        {({ demandes }) => {
          const enAttente = demandes.filter((d) => d.statut === "en_attente");
          const decidees = demandes.filter((d) => d.statut !== "en_attente");
          return (
            <>
              <Section titre={`En attente (${enAttente.length})`}>
                {enAttente.length ? (
                  <ul className="liste">
                    {enAttente.map((demande) => (
                      <li key={demande.id}>
                        <CarteDemande demande={demande} entete={<Demandeur demande={demande} />}>
                          <Absents demande={demande} />
                          <div className="actions">
                            <button
                              type="button"
                              className="bouton"
                              aria-label={`Valider la demande de ${demande.employe.nom}, ${demande.numero}`}
                              onClick={() => setChoix({ demande, decision: "validee" })}
                            >
                              Valider
                            </button>
                            <button
                              type="button"
                              className="bouton bouton-secondaire"
                              aria-label={`Refuser la demande de ${demande.employe.nom}, ${demande.numero}`}
                              onClick={() => setChoix({ demande, decision: "refusee" })}
                            >
                              Refuser
                            </button>
                          </div>
                        </CarteDemande>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EtatVide titre="Aucune demande à valider">
                    <p>Les nouvelles demandes apparaîtront ici.</p>
                  </EtatVide>
                )}
              </Section>
              <Section titre="Historique">
                {decidees.length ? (
                  <ul className="liste">
                    {decidees.map((demande) => (
                      <li key={demande.id}>
                        <CarteDemande demande={demande} entete={<Demandeur demande={demande} />} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EtatVide titre="Aucune décision pour le moment" />
                )}
              </Section>
            </>
          );
        }}
      </Resultat>
      {choix && <Decision {...choix} surFermer={() => setChoix(null)} surDecision={lecture.relire} />}
    </Page>
  );
}

export function Demandeur({ demande }: Readonly<{ demande: DemandeEquipe }>) {
  return (
    <p className="demandeur">
      <strong>{demande.employe.nom}</strong> · {demande.employe.service}
    </p>
  );
}

function Absents({ demande }: Readonly<{ demande: DemandeEquipe }>) {
  if (!demande.dates.length) return null;
  if (!demande.absents.length) return <p className="aide">Aucun collègue absent sur cette période.</p>;
  return (
    <div className="absents">
      <p>{compter(demande.absents.length, "collègue absent", "collègues absents")} sur cette période :</p>
      <ul>
        {avecCles(demande.absents, (absent) => `${absent.nom} ${absent.dates.join(" ")}`).map(({ cle, element: absent }) => (
          <li key={cle}>
            {absent.nom}, {TYPES_DEMANDE[absent.type].toLowerCase()} {ecrireDates(absent.type, absent.dates)} (
            {STATUTS[absent.statut].toLowerCase()})
          </li>
        ))}
      </ul>
    </div>
  );
}

function Decision({ demande, decision, surFermer, surDecision }: Choix & { surFermer: () => void; surDecision: () => void }) {
  const [commentaire, setCommentaire] = useState("");
  const [manque, setManque] = useState(false);
  const annoncer = useAnnonce();
  const refus = decision === "refusee";
  return (
    <Confirmation
      titre={`${refus ? "Refuser" : "Valider"} la demande de ${demande.employe.nom} ?`}
      action={refus ? "Refuser la demande" : "Valider la demande"}
      danger={refus}
      surFermer={surFermer}
      surConfirmer={async () => {
        await api.poster(`/api/demandes/${demande.id}/decision`, { decision, commentaire: commentaire.trim() });
        annoncer(`Demande ${demande.numero} ${refus ? "refusée" : "validée"}.`);
        surDecision();
      }}
      avantEnvoi={(formulaire) => {
        const complet = !refus || commentaire.trim() !== "";
        setManque(!complet);
        if (!complet) montrerPremiereErreur(formulaire);
        return complet;
      }}
    >
      <p>
        {nommerDemande(demande)}
        {demande.dates.length > 0 && `, ${ecrireDates(demande.type, demande.dates)}, ${compter(demande.nombre_jours, "jour")}`}
      </p>
      {!refus && demande.sous_type === "annuel" && <p>Les jours seront retirés du solde de {demande.employe.nom}.</p>}
      {!refus && demande.type === "attestation" && <p>Le document sera délivré aussitôt.</p>}
      <ChampLong
        libelle={refus ? "Raison du refus" : "Commentaire (facultatif)"}
        aide={`${demande.employe.nom} lira ce texte.`}
        maxLength={500}
        value={commentaire}
        onChange={(e) => setCommentaire(e.target.value)}
        erreur={manque && !commentaire.trim() ? "Expliquez la raison du refus." : null}
      />
    </Confirmation>
  );
}
