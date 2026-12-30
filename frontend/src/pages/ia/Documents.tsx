import { type DragEvent, useEffect, useRef, useState } from "react";

import { api, ErreurApi } from "../../api/client";
import { useAction, useLecture } from "../../api/requetes";
import type { DocumentRH, Sante } from "../../api/types";
import { useAnnonce } from "../../composants/Annonces";
import { Carreau, type Matiere } from "../../composants/Carreau";
import { ChampListe, ChampTexte } from "../../composants/Champ";
import { Confirmation } from "../../composants/Dialogue";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page } from "../../composants/Page";
import { type Colonne, Tableau } from "../../composants/Tableau";
import { aujourdhui, ecrireCourt, ecrireMoment } from "../../outils/dates";
import { CATEGORIES_PERSONNEL, compter, majuscule, TYPES_DOCUMENT } from "../../outils/libelles";

type Index = { documents: number; fragments: number };
type Etat = "en_vigueur" | "a_venir" | "remplace";

const ETATS: Record<Etat, { nom: string; matiere: Matiere }> = {
  en_vigueur: { nom: "En vigueur", matiere: "conge" },
  a_venir: { nom: "À venir", matiere: "attente-conge" },
  remplace: { nom: "Remplacé", matiere: "repos" },
};

function lireEtat(d: DocumentRH): Etat {
  if (d.en_vigueur) return "en_vigueur";
  return d.date_effet > aujourdhui() ? "a_venir" : "remplace";
}

const choisirColonnes = (remplacer: (d: DocumentRH) => void): Colonne<DocumentRH>[] => [
  {
    titre: "Document",
    valeur: (d) => (
      <span className="avec-carreau">
        <Carreau matiere={ETATS[lireEtat(d)].matiere} rang={d.version + d.titre.length} petit />
        <span>
          <strong>{d.titre}</strong>
          <span className="aide">
            {TYPES_DOCUMENT[d.type_document] ?? d.type_document}, version {d.version}
          </span>
        </span>
      </span>
    ),
  },
  { titre: "Public", valeur: (d) => majuscule(d.categorie_personnel) },
  {
    titre: "Date d'effet",
    valeur: (d) => (
      <span>
        <span className="date">{ecrireCourt(d.date_effet)}</span>
        {d.importe_le && <span className="aide">Importé par {d.importe_par ?? "le service RH"}, {ecrireMoment(d.importe_le)}</span>}
      </span>
    ),
  },
  {
    titre: "État",
    valeur: (d) => (
      <span className="statut" data-statut={d.en_vigueur ? "validee" : undefined}>
        {ETATS[lireEtat(d)].nom}
      </span>
    ),
  },
  {
    titre: "Action",
    valeur: (d) =>
      d.en_vigueur && (
        <button type="button" className="lien" onClick={() => remplacer(d)}>
          Remplacer<span className="masque"> {d.titre}</span>
        </button>
      ),
  },
];

/** Documents lus par l'assistant : import, versions et mise à jour de l'index. */
export function Documents() {
  const lecture = useLecture<{ documents: DocumentRH[] }>("/api/documents");
  const sante = useLecture<Sante>("/api/sante");
  // Document à remplacer, ou null pour en ajouter un nouveau. `version` remet le formulaire à zéro après un import.
  const [remplace, setRemplace] = useState<DocumentRH | null>(null);
  const [version, setVersion] = useState(0);
  const indexation = useAction();
  const annoncer = useAnnonce();
  const passages = sante.donnees?.index?.fragments;

  function relire() {
    lecture.relire();
    sante.relire();
  }

  return (
    <Page
      onglet="Documents"
      titre={passages ? `L'assistant connaît ${compter(passages, "passage")}.` : "Documents de l'assistant"}
      intro="Il répond avec ces documents, et cite toujours celui qu'il a lu. Si plusieurs versions existent, il lit seulement celle en vigueur."
      outils={
        <button
          type="button"
          className="bouton bouton-secondaire"
          disabled={indexation.enCours}
          onClick={() =>
            void indexation.lancer(async () => {
              const index = await api.poster<Index>("/api/documents/reindexer");
              annoncer(`Index mis à jour : ${ecrireIndex(index)}.`);
              relire();
            })
          }
        >
          {indexation.enCours ? "Mise à jour de l'index…" : "Mettre l'index à jour"}
        </button>
      }
    >
      {indexation.erreur && (
        <p className="texte-erreur" role="alert">
          {indexation.erreur}
        </p>
      )}
      <div className="deux-colonnes colonnes-panneau">
        <Resultat lecture={lecture}>
          {({ documents }) =>
            documents.length ? (
              <Tableau
                legende="Documents RH"
                lignes={documents}
                cle={(d) => `${d.code}-${d.version}`}
                choisie={remplace ? `${remplace.code}-${remplace.version}` : undefined}
                colonnes={choisirColonnes(setRemplace)}
              />
            ) : (
              <EtatVide titre="Aucun document">
                <p>Ajoutez une politique ou une procédure pour que l'assistant puisse la citer.</p>
              </EtatVide>
            )
          }
        </Resultat>
        <Import
          key={`${remplace?.code}-${version}`}
          remplace={remplace}
          surAnnulation={() => setRemplace(null)}
          surFin={(index) => {
            setRemplace(null);
            setVersion(version + 1);
            annoncer(`Document importé. Index : ${ecrireIndex(index)}.`);
            relire();
          }}
        />
      </div>
    </Page>
  );
}

const ecrireIndex = (index: Index) => `${compter(index.documents, "document")}, ${compter(index.fragments, "passage")}`;

/** Panneau d'import : on dépose un fichier, puis on décrit le document. */
function Import({ remplace, surAnnulation, surFin }: Readonly<{ remplace: DocumentRH | null; surAnnulation: () => void; surFin: (index: Index) => void }>) {
  const { enCours, erreur, lancer } = useAction();
  const [fichier, setFichier] = useState("");
  const [survol, setSurvol] = useState(false);
  const champ = useRef<HTMLInputElement>(null);
  // Rempli quand le document existe déjà : le remplacement demande un accord.
  const [conflit, setConflit] = useState<{ message: string; formulaire: FormData } | null>(null);
  useEffect(() => {
    if (remplace) champ.current?.focus();
  }, [remplace]);

  async function envoyer(formulaire: FormData) {
    surFin(await api.poster<Index>("/api/documents", formulaire));
  }

  function deposer(e: DragEvent) {
    e.preventDefault();
    setSurvol(false);
    if (!e.dataTransfer.files.length) return;
    champ.current!.files = e.dataTransfer.files;
    setFichier(e.dataTransfer.files[0].name);
  }

  return (
    <div className="colonne-collee">
      <form
        className="panneau formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          if (enCours) return;
          const formulaire = new FormData(e.currentTarget);
          if (remplace) formulaire.set("code", remplace.code);
          void lancer(async () => {
            try {
              await envoyer(formulaire);
            } catch (e) {
              if (!(e instanceof ErreurApi) || e.code !== "DOCUMENT_EXISTANT") throw e;
              setConflit({ message: e.message, formulaire });
            }
          });
        }}
      >
        <h2>{remplace ? `Remplacer « ${remplace.titre} »` : "Ajouter un document"}</h2>
        {/* Le champ recouvre toute la zone, sans être vu : il reçoit le clic et le fichier déposé. */}
        <label className="depot" data-survol={survol || undefined}>
          <strong>{fichier || "Déposez un fichier ici"}</strong>
          <span className="aide">{fichier ? "Cliquez pour en choisir un autre" : "ou cliquez. PDF, DOCX ou TXT, 10 Mo au maximum."}</span>
          <input
            ref={champ}
            type="file"
            name="fichier"
            aria-label="Fichier"
            required
            accept=".pdf,.docx,.txt"
            onChange={(e) => setFichier(e.target.files?.[0]?.name ?? "")}
            onDragOver={(e) => {
              e.preventDefault();
              setSurvol(true);
            }}
            onDragLeave={() => setSurvol(false)}
            onDrop={deposer}
          />
        </label>
        <ChampTexte libelle="Titre" name="titre" required maxLength={100} defaultValue={remplace?.titre} />
        <div className="champs-cote-a-cote">
          <ChampListe libelle="Type" name="type_document" options={TYPES_DOCUMENT} defaultValue={remplace?.type_document ?? "politique"} />
          <ChampListe
            libelle="Public"
            name="categorie_personnel"
            options={Object.fromEntries(CATEGORIES_PERSONNEL.map((categorie) => [categorie, majuscule(categorie)]))}
            defaultValue={remplace?.categorie_personnel ?? "tous"}
          />
        </div>
        <p className="aide">Un document réservé aux managers n'est jamais cité à un employé.</p>
        <div className="champs-cote-a-cote">
          <ChampTexte
            libelle="Version"
            name="version"
            type="number"
            required
            min={remplace ? remplace.version + 1 : 1}
            step={1}
            defaultValue={remplace ? remplace.version + 1 : 1}
          />
          <ChampTexte libelle="Date d'effet" name="date_effet" type="date" required defaultValue={aujourdhui()} />
        </div>
        {erreur && (
          <p className="texte-erreur" role="alert">
            {erreur}
          </p>
        )}
        <div className="actions">
          <button type="submit" className="bouton" disabled={enCours}>
            {enCours ? "Import et indexation…" : "Importer le document"}
          </button>
          {remplace && (
            <button type="button" className="bouton bouton-secondaire" onClick={surAnnulation} disabled={enCours}>
              Annuler
            </button>
          )}
        </div>
      </form>
      {conflit && (
        <Confirmation
          titre="Remplacer la version actuelle ?"
          action="Remplacer le document"
          danger
          surFermer={() => setConflit(null)}
          surConfirmer={async () => {
            conflit.formulaire.set("remplacer", "true");
            await envoyer(conflit.formulaire);
          }}
        >
          <p>{conflit.message}</p>
          <p>À partir de sa date d'effet, l'assistant citera cette version à la place de l'ancienne.</p>
        </Confirmation>
      )}
    </div>
  );
}
