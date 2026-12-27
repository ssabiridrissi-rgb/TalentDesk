import { useState } from "react";

import { api } from "../api/client";
import { useAction } from "../api/requetes";
import type { Demande, DemandeEquipe } from "../api/types";
import { ajouterJours, estWeekend, listerPeriode, trouverLundi } from "../outils/dates";
import { donnerPrenom, ecrireDates, TYPES_DEMANDE } from "../outils/libelles";
import { ChampTexte, montrerPremiereErreur } from "./Champ";

export type Choix = "validee" | "refusee";

/** Jours travaillés couverts par une demande. */
export function listerJours({ type, dates }: Pick<Demande, "type" | "dates">): string[] {
  if (!dates.length || type === "teletravail") return dates;
  return listerPeriode(dates[0], dates[dates.length - 1]).filter((jour) => !estWeekend(jour));
}

/** « Nadia : formation du 5 au 7 avril. » ou « Personne d'autre n'est absent. » */
export function raconterAbsents({ absents, dates }: DemandeEquipe): string {
  if (!dates.length) return "";
  if (!absents.length) return "Personne d'autre n'est absent.";
  return absents.map((a) => `${donnerPrenom(a.nom)} : ${TYPES_DEMANDE[a.type].toLowerCase()} ${ecrireDates(a.type, a.dates)}.`).join(" ");
}

/** Première semaine à montrer : un peu avant la demande, jamais avant la semaine en cours. */
export function cadrer(jour: string | undefined, aujourdhui: string, avant: number): string {
  const semaine = trouverLundi(aujourdhui);
  if (!jour) return semaine;
  const voulue = ajouterJours(trouverLundi(jour), -7 * avant);
  return voulue < semaine ? semaine : voulue;
}

/**
 * Valider ou refuser une demande. Un mot peut accompagner la validation ; il est obligatoire pour un refus.
 * À utiliser avec key={demande.id} : le texte écrit pour une personne ne doit pas passer à la suivante.
 */
export function Decision({ demande, verbe, surDecision }: { demande: DemandeEquipe; verbe: string; surDecision: (choix: Choix) => void }) {
  const [mode, setMode] = useState<"choix" | "mot" | "refus">("choix");
  const [commentaire, setCommentaire] = useState("");
  const [manque, setManque] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const prenom = donnerPrenom(demande.employe.nom);

  function decider(decision: Choix) {
    void lancer(async () => {
      await api.poster(`/api/demandes/${demande.id}/decision`, { decision, commentaire: commentaire.trim() });
      surDecision(decision);
    });
  }

  const alerte = erreur && (
    <p className="texte-erreur" role="alert">
      {erreur}
    </p>
  );

  if (mode === "choix") {
    return (
      <div className="decision">
        {alerte}
        <div className="actions">
          <button type="button" className="bouton" disabled={enCours} onClick={() => decider("validee")}>
            {verbe}
          </button>
          <button type="button" className="bouton bouton-secondaire" disabled={enCours} onClick={() => setMode("refus")}>
            Refuser
          </button>
          <button type="button" className="lien" disabled={enCours} onClick={() => setMode("mot")}>
            Ajouter un mot
          </button>
        </div>
      </div>
    );
  }

  const refus = mode === "refus";
  return (
    <form
      className="decision"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (enCours) return;
        if (refus && !commentaire.trim()) {
          setManque(true);
          return montrerPremiereErreur(e.currentTarget);
        }
        decider(refus ? "refusee" : "validee");
      }}
    >
      <ChampTexte
        libelle={refus ? `Expliquez votre refus à ${prenom}` : `Votre mot pour ${prenom}`}
        autoFocus
        maxLength={500}
        value={commentaire}
        onChange={(e) => setCommentaire(e.target.value)}
        erreur={refus && manque && !commentaire.trim() ? "Écrivez la raison du refus." : null}
      />
      {alerte}
      <div className="actions">
        <button type="submit" className="bouton" disabled={enCours}>
          {refus ? "Refuser la demande" : verbe}
        </button>
        <button type="button" className="lien" onClick={() => setMode("choix")}>
          Retour
        </button>
      </div>
    </form>
  );
}
