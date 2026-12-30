import { Fragment, type ReactNode } from "react";
import { Link } from "react-router";

import type { AppelOutil, Confirmation, Message as Donnees, Source } from "../../api/types";
import { ResultatOutil, Valeurs } from "../../composants/Valeurs";
import { ecrireCourt } from "../../outils/dates";
import { avecCles } from "../../outils/listes";
import { compter, ecrireDates, ecrireDuree, ETATS_CONFIRMATION, nommerEtape, TYPES_DEMANDE } from "../../outils/libelles";

type Props = {
  message: Donnees;
  /** true pendant l'envoi d'une réponse : on ne confirme pas deux fois. */
  occupe: boolean;
  surReponse: (confirmation: Confirmation, accepte: boolean) => void;
};

/** Un message de la conversation, avec ses sources, ses outils et sa confirmation. */
export function Message({ message, occupe, surReponse }: Readonly<Props>) {
  const { auteur, texte, sources, outils, confirmation, confirmation_etat, duree_ms } = message;
  const demandeCreee = outils.some((outil) => outil.nom === "creer_demande_rh" && outil.succes);
  return (
    <article className="message" data-auteur={auteur}>
      <h2 className="masque">{auteur === "employe" ? "Vous" : "Assistant"}</h2>
      <Texte texte={texte} />
      {confirmation && (
        <Recapitulatif confirmation={confirmation}>
          {confirmation_etat === "en_attente" ? (
            <div className="actions">
              <button type="button" className="bouton" disabled={occupe} onClick={() => surReponse(confirmation, true)}>
                Confirmer la demande
              </button>
              <button type="button" className="bouton bouton-secondaire" disabled={occupe} onClick={() => surReponse(confirmation, false)}>
                Annuler
              </button>
            </div>
          ) : (
            confirmation_etat && <p className="aide">{ETATS_CONFIRMATION[confirmation_etat]}</p>
          )}
        </Recapitulatif>
      )}
      {demandeCreee && <Link to="/demandes">Voir mes demandes</Link>}
      {sources.length > 0 && <Sources sources={sources} />}
      {outils.length > 0 && <Outils outils={outils} />}
      {duree_ms !== null && <p className="aide">Réponse en {ecrireDuree(duree_ms)}</p>}
    </article>
  );
}

/** Texte de l'assistant : lignes, listes à tirets et mots en gras. React protège le reste : aucun HTML n'est interprété. */
export function Texte({ texte }: Readonly<{ texte: string }>) {
  const blocs: (string | string[])[] = [];
  for (const ligne of texte.split("\n").filter((l) => l.trim())) {
    const element = /^\s*[-*•]\s+(.*)/.exec(ligne)?.[1];
    const dernier = blocs.at(-1);
    if (element === undefined) blocs.push(ligne);
    else if (Array.isArray(dernier)) dernier.push(element);
    else blocs.push([element]);
  }
  return (
    <div className="message-texte">
      {avecCles(blocs, String).map(({ cle, element: bloc }) =>
        Array.isArray(bloc) ? (
          <ul key={cle}>
            {avecCles(bloc, String).map(({ cle: cleLigne, element }) => (
              <li key={cleLigne}>{mettreEnGras(element)}</li>
            ))}
          </ul>
        ) : (
          <p key={cle}>{mettreEnGras(bloc)}</p>
        ),
      )}
    </div>
  );
}

const mettreEnGras = (texte: string) =>
  avecCles(texte.split(/(\*\*[^*]+\*\*)/), String).map(({ cle, element }) =>
    element.startsWith("**") && element.length > 4 ? <strong key={cle}>{element.slice(2, -2)}</strong> : <Fragment key={cle}>{element}</Fragment>,
  );

function Recapitulatif({ confirmation, children }: Readonly<{ confirmation: Confirmation; children: ReactNode }>) {
  const { type, dates, nombre_jours, solde_restant, motif, validateur } = confirmation;
  const lignes: [string, string | null][] = [
    ["Type", TYPES_DEMANDE[type] ?? type],
    ["Dates", dates.length ? ecrireDates(type, dates) : null],
    ["Jours décomptés", type === "attestation" ? null : compter(nombre_jours, "jour")],
    ["Solde après validation", type === "conge" ? compter(solde_restant, "jour") : null],
    ["Motif", motif],
    ["Validation par", validateur],
  ];
  return (
    <section className="carte confirmation" data-nature={type} aria-label="Demande préparée">
      <dl className="fiche">
        {lignes
          .filter(([, valeur]) => valeur)
          .map(([titre, valeur]) => (
            <div key={titre}>
              <dt>{titre}</dt>
              <dd>{valeur}</dd>
            </div>
          ))}
      </dl>
      {children}
    </section>
  );
}

function Sources({ sources }: Readonly<{ sources: Source[] }>) {
  return (
    <details className="details">
      <summary>{compter(sources.length, "source")}</summary>
      <ul>
        {avecCles(sources, (source) => `${source.document} ${source.section}`).map(({ cle, element: source }) => (
          <li key={cle}>
            <strong>{source.document}</strong>, section {source.section}
            <br />
            <span className="aide">
              Version {source.version}, en vigueur depuis le {ecrireCourt(source.date_effet)}
            </span>
            <blockquote>{source.extrait}</blockquote>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Outils({ outils }: Readonly<{ outils: AppelOutil[] }>) {
  return (
    <details className="details">
      <summary>{compter(outils.length, "outil utilisé", "outils utilisés")}</summary>
      <ol>
        {avecCles(outils, (outil) => outil.nom).map(({ cle, element: outil }) => (
          <li key={cle} data-succes={outil.succes}>
            <strong>{nommerEtape(outil.nom, outil.parametres.rubrique)}</strong> <code>{outil.nom}</code>
            {!outil.succes && <span className="texte-erreur"> Échec</span>}
            <p className="aide">Paramètres</p>
            <Valeurs valeur={outil.parametres} />
            <p className="aide">Résultat</p>
            <ResultatOutil resultat={outil.resultat} />
          </li>
        ))}
      </ol>
    </details>
  );
}
