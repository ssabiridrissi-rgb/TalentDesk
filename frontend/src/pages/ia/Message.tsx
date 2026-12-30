import { Fragment } from "react";
import { Link } from "react-router";

import type { AppelOutil, Confirmation, Message as Donnees, Source } from "../../api/types";
import { Carreau, Frise, type Matiere } from "../../composants/Carreau";
import { ResultatOutil, Valeurs } from "../../composants/Valeurs";
import { ecrireJour } from "../../outils/dates";
import { compter, ecrireDates, ecrireDuree, ETATS_CONFIRMATION, lierPonctuation, nommerEtape, resumerOutil, TYPES_DEMANDE, viserValidateur } from "../../outils/libelles";
import { avecCles } from "../../outils/listes";

type Props = {
  message: Donnees;
  /** true pendant l'envoi d'une réponse : on ne confirme pas deux fois. */
  occupe: boolean;
  surReponse: (confirmation: Confirmation, accepte: boolean) => void;
  /** Passage ouvert à côté de la conversation. */
  source: Source | null;
  surSource: (source: Source | null) => void;
};

/** La question en grand, comme sur le mur : c'est elle qui donne le sujet de l'écran. */
export function Question({ texte }: Readonly<{ texte: string }>) {
  return (
    <article className="question" data-longue={texte.length > 140 || undefined}>
      <h2 className="masque">Vous</h2>
      <p>{lierPonctuation(`« ${texte} »`)}</p>
    </article>
  );
}

/** Un message de la conversation : ce que l'agent a fait, sa réponse, ses sources et sa confirmation. */
export function Message({ message, occupe, surReponse, source, surSource }: Readonly<Props>) {
  const { auteur, texte, sources, outils, confirmation, confirmation_etat, duree_ms } = message;
  if (auteur === "employe") return <Question texte={texte} />;
  const demandeCreee = outils.some((outil) => outil.nom === "creer_demande_rh" && outil.succes);
  return (
    <article className="reponse">
      <h2 className="masque">Assistant</h2>
      {outils.length > 0 && (
        <ol className="etapes">
          {avecCles(outils, (outil) => outil.nom).map(({ cle, element: outil }, n) => (
            <Etape
              key={cle}
              rang={n}
              outil={outil.nom}
              titre={nommerEtape(outil.nom, outil.parametres.rubrique)}
              detail={resumerOutil(outil.nom, outil.resultat)}
              succes={outil.succes}
            />
          ))}
        </ol>
      )}
      <div className="carte">
        {confirmation && <h3>{decrire(confirmation)}</h3>}
        {confirmation ? <Recapitulatif confirmation={confirmation} texte={texte} /> : <Texte texte={texte} />}
        {confirmation && confirmation_etat === "en_attente" && (
          <div className="actions">
            <button type="button" className="bouton" disabled={occupe} onClick={() => surReponse(confirmation, true)}>
              Envoyer {viserValidateur(confirmation.validateur)}
            </button>
            <button type="button" className="bouton bouton-secondaire" disabled={occupe} onClick={() => surReponse(confirmation, false)}>
              Annuler
            </button>
          </div>
        )}
        {confirmation_etat && confirmation_etat !== "en_attente" && <p className="aide">{ETATS_CONFIRMATION[confirmation_etat]}</p>}
        {demandeCreee && <Link to="/annee">Voir mes demandes</Link>}
        {outils.length > 0 && <Outils outils={outils} />}
        {duree_ms !== null && <p className="aide">Réponse en {ecrireDuree(duree_ms)}</p>}
      </div>
      {sources.length > 0 && <Sources sources={sources} choisie={source} surChoix={surSource} />}
    </article>
  );
}

/** « Congé, du 5 au 9 avril 2027 ». */
const decrire = ({ type, dates }: Confirmation) =>
  dates.length ? `${TYPES_DEMANDE[type]}, ${ecrireDates(type, dates)}` : TYPES_DEMANDE[type];

/** L'essentiel avant d'accepter. Le texte complet de l'agent reste à portée, dans un détail à ouvrir. */
function Recapitulatif({ confirmation, texte }: Readonly<{ confirmation: Confirmation; texte: string }>) {
  const { type, nombre_jours, solde_restant, motif, validateur } = confirmation;
  // Avant « Voici la demande », l'agent peut dire ce qui est arrivé à une autre demande : cela reste visible.
  const debut = texte.indexOf("Voici la demande");
  if (debut < 0) return <Texte texte={texte} />;
  return (
    <>
      {debut > 0 && <Texte texte={texte.slice(0, debut)} />}
      <div className="message-texte">
        {type !== "attestation" && (
          <p>
            {compter(nombre_jours, "jour")}.{type === "conge" && ` Il vous restera ${compter(solde_restant, "jour")}.`}
          </p>
        )}
        {motif && <p>Motif : {motif}</p>}
        <p>Validation par {validateur}</p>
      </div>
      <details className="details">
        <summary>Texte complet de l'agent</summary>
        <Texte texte={texte} />
      </details>
    </>
  );
}

const MATIERES: Record<string, Matiere> = {
  consulter_dossier_employe: "conge",
  calculer_conges: "ouvre",
  verifier_demande_rh: "ferie",
  rechercher_formations: "formation",
  creer_demande_rh: "attente-conge",
};

/** Une étape de l'agent : elle pose un carreau, rouge si elle a échoué. */
export function Etape({ outil, titre, detail, succes, rang }: Readonly<{ outil: string; titre: string; detail?: string; succes: boolean; rang: number }>) {
  return (
    <li data-succes={succes}>
      <Carreau matiere={succes ? (MATIERES[outil] ?? "ouvre") : "refus"} rang={rang + 3} mouvement="pose" />
      <span>
        <strong>
          {titre}
          {!succes && " : échec"}
        </strong>
        {detail && <span>{detail}</span>}
      </span>
    </li>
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
  avecCles(lierPonctuation(texte).split(/(\*\*[^*]+\*\*)/), String).map(({ cle, element }) =>
    element.startsWith("**") && element.length > 4 ? <strong key={cle}>{element.slice(2, -2)}</strong> : <Fragment key={cle}>{element}</Fragment>,
  );

/** Chaque politique garde la couleur du sujet qu'elle traite. */
function choisirCouleur({ document }: Source): Matiere {
  if (/télétravail/i.test(document)) return "teletravail";
  return /formation/i.test(document) ? "formation" : "conge";
}

/** Passages lus par l'assistant. En ouvrir un l'affiche à côté, ou dessous sur un petit écran. */
function Sources({ sources, choisie, surChoix }: Readonly<{ sources: Source[]; choisie: Source | null; surChoix: (source: Source | null) => void }>) {
  return (
    <div className="sources">
      <h3>Réponse tirée de {compter(sources.length, "passage")}</h3>
      <ul>
        {avecCles(sources, (source) => `${source.document} ${source.section}`).map(({ cle, element: source }, n) => (
          <li key={cle}>
            <button type="button" aria-expanded={source === choisie} onClick={() => surChoix(source === choisie ? null : source)}>
              <Carreau matiere={choisirCouleur(source)} rang={n + 1} />
              <span>
                <strong>{source.document}</strong>
                <span>Section {source.section}</span>
              </span>
            </button>
            {source === choisie && <blockquote>{source.extrait}</blockquote>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** La page du document, avec le passage lu surligné. */
export function Feuille({ source, surFermer }: Readonly<{ source: Source; surFermer: () => void }>) {
  return (
    <article className="papier feuille" aria-label={`Passage de ${source.document}`}>
      <Frise matieres={[choisirCouleur(source)]} />
      <div className="papier-texte">
        <header>
          <h2>{source.document}</h2>
          <span className="aide">
            Version {source.version}, {ecrireJour(source.date_effet)}
          </span>
        </header>
        <h3>{source.section}</h3>
        <p>
          <mark>{source.extrait}</mark>
        </p>
        <button type="button" className="lien" onClick={surFermer}>
          Revenir au calendrier
        </button>
      </div>
    </article>
  );
}

function Outils({ outils }: Readonly<{ outils: AppelOutil[] }>) {
  return (
    <details className="details">
      <summary>{compter(outils.length, "outil utilisé", "outils utilisés")}</summary>
      <ol>
        {avecCles(outils, (outil) => outil.nom).map(({ cle, element: outil }) => (
          <li key={cle} data-succes={outil.succes}>
            <code>{outil.nom}</code>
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
