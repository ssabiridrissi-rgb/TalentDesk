import { type ReactNode, useState } from "react";
import { useSearchParams } from "react-router";

import { api, telecharger } from "../api/client";
import { useAction } from "../api/requetes";
import type { Demande, Etude, Statut } from "../api/types";
import { ecrireJour } from "../outils/dates";
import { compter, donnerPrenom, ecrireDates, nommerDemande, STATUTS, TYPES_DEMANDE, viserValidateur } from "../outils/libelles";
import { avecCles } from "../outils/listes";
import { useAnnonce } from "./Annonces";
import { Carreau, choisirMatiere } from "./Carreau";
import { ChampListe } from "./Champ";
import { Confirmation } from "./Dialogue";

/** Statut écrit en toutes lettres. La couleur s'ajoute au mot, elle ne le remplace pas. */
export function MotStatut({ statut }: Readonly<{ statut: Statut }>) {
  return (
    <span className="statut" data-statut={statut}>
      {STATUTS[statut]}
    </span>
  );
}

/** « Congé annuel, du 5 au 9 avril ». */
export const decrireDemande = (demande: Pick<Demande, "type" | "sous_type" | "session" | "dates">) =>
  nommerDemande(demande) + (demande.dates.length ? `, ${ecrireDates(demande.type, demande.dates)}` : "");

/** Où en est la demande, en une phrase. */
function raconter({ statut, decision, validateur, creee_le }: Demande): string {
  if (statut === "en_attente") return `Envoyée ${viserValidateur(validateur)} le ${ecrireJour(creee_le)}`;
  if (!decision) return `Créée le ${ecrireJour(creee_le)}`;
  // Le validateur est « Salma Bennani (manager) » ou « Service RH ».
  const auteur = decision.validateur === "Service RH" ? "le service RH" : donnerPrenom(decision.validateur);
  if (decision.commentaire) return `${auteur.replace("le service", "Service")} : « ${decision.commentaire} »`;
  return `${STATUTS[decision.decision]} par ${auteur} le ${ecrireJour(decision.decidee_le)}`;
}

/** Une demande : son carreau, ce qui est demandé, où elle en est, et ce qu'on peut faire. */
export function LigneDemande({ demande, qui, rang, children }: Readonly<{ demande: Demande; qui?: string; rang?: number; children?: ReactNode }>) {
  const details = [demande.nombre_jours > 0 && compter(demande.nombre_jours, "jour"), demande.motif, demande.numero].filter(Boolean);
  return (
    <article className="demande" data-nature={demande.type} aria-label={`${demande.numero}, ${decrireDemande(demande)}`}>
      <Carreau matiere={choisirMatiere(demande.type, demande.statut)} rang={rang ?? demande.id} />
      <div className="demande-texte">
        <h3>
          {qui && `${qui} : `}
          {decrireDemande(demande)}
        </h3>
        <p>{raconter(demande)}</p>
        <p>{details.join(" · ")}</p>
      </div>
      <MotStatut statut={demande.statut} />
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
      <ul className="demandes">
        {demandes.map((demande) => (
          <li key={demande.id}>
            <LigneDemande demande={demande}>
              {demande.attestation && <BoutonAttestation demande={demande} />}
              {demande.annulable && (
                <button type="button" className="bouton bouton-secondaire" onClick={() => setAAnnuler(demande)}>
                  Annuler<span className="masque"> la demande</span>
                </button>
              )}
            </LigneDemande>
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
          <p>{decrireDemande(aAnnuler)}. Pour la rétablir, il faudra faire une nouvelle demande.</p>
        </Confirmation>
      )}
    </>
  );
}

/** Le PDF demande le jeton de connexion : un simple lien ne suffit pas. */
export function BoutonAttestation({ demande }: Readonly<{ demande: Demande }>) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <>
      <button
        type="button"
        className="bouton bouton-secondaire"
        disabled={enCours}
        onClick={() => void lancer(() => telecharger(`/api/demandes/${demande.id}/attestation.pdf`, `attestation-${demande.numero}.pdf`))}
      >
        Télécharger le PDF
      </button>
      {erreur && (
        <p className="texte-erreur" role="alert">
          {erreur}
        </p>
      )}
    </>
  );
}

/** Règles non respectées, avec les mots du backend. */
export function Anomalies({ etude }: Readonly<{ etude: Etude }>) {
  return (
    <ul className="anomalies">
      {avecCles(etude.anomalies, (anomalie) => anomalie.message).map(({ cle, element: anomalie }) => (
        <li key={cle}>{anomalie.message}</li>
      ))}
    </ul>
  );
}

/** Filtres « statut » et « type », gardés dans l'adresse : le bouton Retour du navigateur les retrouve. */
export function useFiltresDemandes() {
  const [parametres, setParametres] = useSearchParams();
  const filtres = { statut: parametres.get("statut") ?? "", type: parametres.get("type") ?? "" };
  const regler = (nouveaux: Record<string, string>) =>
    setParametres(
      (avant) => {
        const suivants = new URLSearchParams(avant);
        for (const [nom, valeur] of Object.entries(nouveaux)) valeur ? suivants.set(nom, valeur) : suivants.delete(nom);
        return suivants;
      },
      { replace: true, preventScrollReset: true },
    );
  const champs = (
    <div className="filtres" role="search" aria-label="Filtrer les demandes">
      <ChampListe libelle="Statut" vide="Tous les statuts" options={STATUTS} value={filtres.statut} onChange={(e) => regler({ statut: e.target.value })} />
      <ChampListe libelle="Type" vide="Tous les types" options={TYPES_DEMANDE} value={filtres.type} onChange={(e) => regler({ type: e.target.value })} />
    </div>
  );
  return { filtres, champs, actifs: Boolean(filtres.statut || filtres.type), effacer: () => regler({ statut: "", type: "" }) };
}
