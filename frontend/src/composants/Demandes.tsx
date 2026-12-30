import { useState, type ReactNode } from "react";

import { api, telecharger } from "../api/client";
import { useAction } from "../api/requetes";
import type { Demande, Statut } from "../api/types";
import { ecrireMoment } from "../outils/dates";
import { compter, ecrireDates, nommerDemande, STATUTS } from "../outils/libelles";
import { useAnnonce } from "./Annonces";
import { Confirmation } from "./Dialogue";

/** Statut écrit en toutes lettres. La couleur s'ajoute au mot, elle ne le remplace pas. */
export function BadgeStatut({ statut }: Readonly<{ statut: Statut }>) {
  return (
    <span className="badge" data-statut={statut}>
      {STATUTS[statut]}
    </span>
  );
}

/** Une demande : ce qui est demandé, quand, où elle en est, et ce qu'on peut faire. */
export function CarteDemande({ demande, entete, children }: Readonly<{ demande: Demande; entete?: ReactNode; children?: ReactNode }>) {
  const { decision } = demande;
  return (
    <article className="carte demande" data-nature={demande.type} aria-label={`${demande.numero}, ${nommerDemande(demande)}`}>
      <div className="demande-entete">
        <div>
          {entete}
          <h3>{nommerDemande(demande)}</h3>
          <p>
            {demande.dates.length > 0 && `${ecrireDates(demande.type, demande.dates)} · ${compter(demande.nombre_jours, "jour")} · `}
            {demande.numero}
          </p>
        </div>
        <BadgeStatut statut={demande.statut} />
      </div>
      {demande.motif && <p>Motif : {demande.motif}</p>}
      {demande.statut === "en_attente" && <p className="aide">Validation par : {demande.validateur}</p>}
      {decision && (
        <p>
          {STATUTS[decision.decision]} par {decision.validateur}, {ecrireMoment(decision.decidee_le)}
          {decision.commentaire && ` : « ${decision.commentaire} »`}
        </p>
      )}
      {children}
    </article>
  );
}

/** Les demandes de la personne connectée, avec l'annulation et le PDF de l'attestation. */
export function MesDemandes({ demandes, surChangement }: Readonly<{ demandes: Demande[]; surChangement: () => void }>) {
  const [aAnnuler, setAAnnuler] = useState<Demande | null>(null);
  const annoncer = useAnnonce();
  return (
    <>
      <ul className="liste">
        {demandes.map((demande) => (
          <li key={demande.id}>
            <CarteDemande demande={demande}>
              {(demande.annulable || demande.attestation) && (
                <div className="actions">
                  {demande.attestation && <BoutonAttestation demande={demande} />}
                  {demande.annulable && (
                    <button type="button" className="bouton bouton-secondaire" onClick={() => setAAnnuler(demande)}>
                      Annuler la demande
                    </button>
                  )}
                </div>
              )}
            </CarteDemande>
          </li>
        ))}
      </ul>
      {aAnnuler && (
        <Confirmation
          titre={`Annuler la demande ${aAnnuler.numero} ?`}
          action="Annuler la demande"
          retour="Garder la demande"
          danger
          surFermer={() => setAAnnuler(null)}
          surConfirmer={async () => {
            await api.poster(`/api/demandes/${aAnnuler.id}/annuler`);
            annoncer(`Demande ${aAnnuler.numero} annulée.`);
            surChangement();
          }}
        >
          <p>
            {nommerDemande(aAnnuler)}
            {aAnnuler.dates.length > 0 && `, ${ecrireDates(aAnnuler.type, aAnnuler.dates)}`}. Pour la rétablir, il faudra faire une
            nouvelle demande.
          </p>
        </Confirmation>
      )}
    </>
  );
}

function BoutonAttestation({ demande }: Readonly<{ demande: Demande }>) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <>
      <button
        type="button"
        className="bouton"
        disabled={enCours}
        onClick={() => void lancer(() => telecharger(`/api/demandes/${demande.id}/attestation.pdf`, `attestation-${demande.numero}.pdf`))}
      >
        Télécharger l'attestation
      </button>
      {erreur && (
        <p className="texte-erreur" role="alert">
          {erreur}
        </p>
      )}
    </>
  );
}
