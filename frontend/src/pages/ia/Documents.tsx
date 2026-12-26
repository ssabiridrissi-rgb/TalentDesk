import { useState } from "react";

import { api, ErreurApi } from "../../api/client";
import { useAction, useLecture } from "../../api/requetes";
import type { DocumentRH } from "../../api/types";
import { useAnnonce } from "../../composants/Annonces";
import { ChampListe, ChampTexte } from "../../composants/Champ";
import { Confirmation, Dialogue } from "../../composants/Dialogue";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page } from "../../composants/Page";
import { Tableau } from "../../composants/Tableau";
import { aujourdhui, ecrireCourt, ecrireMoment } from "../../outils/dates";
import { CATEGORIES_PERSONNEL, compter, TYPES_DOCUMENT } from "../../outils/libelles";

type Index = { documents: number; fragments: number };

/** Documents lus par l'assistant : import, versions et mise à jour de l'index. */
export function Documents() {
  const lecture = useLecture<{ documents: DocumentRH[] }>("/api/documents");
  const [importer, setImporter] = useState<{ remplace: DocumentRH | null } | null>(null);
  const indexation = useAction();
  const annoncer = useAnnonce();
  return (
    <Page
      titre="Documents"
      intro="L'assistant répond avec ces documents. Si plusieurs versions existent, il lit seulement celle en vigueur."
      actions={
        <>
          <button type="button" className="bouton" onClick={() => setImporter({ remplace: null })}>
            Importer un document
          </button>
          <button
            type="button"
            className="bouton bouton-secondaire"
            disabled={indexation.enCours}
            onClick={() =>
              void indexation.lancer(async () => {
                const index = await api.poster<Index>("/api/documents/reindexer");
                annoncer(`Index mis à jour : ${ecrireIndex(index)}.`);
              })
            }
          >
            {indexation.enCours ? "Mise à jour de l'index…" : "Mettre l'index à jour"}
          </button>
        </>
      }
    >
      {indexation.erreur && (
        <p className="texte-erreur" role="alert">
          {indexation.erreur}
        </p>
      )}
      <Resultat lecture={lecture}>
        {({ documents }) =>
          documents.length ? (
            <Tableau
              legende="Documents RH"
              lignes={documents}
              cle={(d) => `${d.code}-${d.version}`}
              colonnes={[
                { titre: "Titre", valeur: (d) => d.titre },
                { titre: "Type", valeur: (d) => TYPES_DOCUMENT[d.type_document] ?? d.type_document },
                { titre: "Public", valeur: (d) => d.categorie_personnel },
                { titre: "Version", valeur: (d) => d.version, nombre: true },
                { titre: "Date d'effet", valeur: (d) => ecrireCourt(d.date_effet) },
                {
                  titre: "État",
                  valeur: (d) => (
                    <span className="badge" data-vigueur={d.en_vigueur}>
                      {d.en_vigueur ? "En vigueur" : d.date_effet > aujourdhui() ? "À venir" : "Remplacé"}
                    </span>
                  ),
                },
                { titre: "Import", valeur: (d) => (d.importe_le ? `${d.importe_par ?? ""}, ${ecrireMoment(d.importe_le)}` : "Corpus d'origine") },
                {
                  titre: "Action",
                  valeur: (d) =>
                    d.en_vigueur && (
                      <button type="button" className="lien" aria-label={`Nouvelle version de ${d.titre}`} onClick={() => setImporter({ remplace: d })}>
                        Nouvelle version
                      </button>
                    ),
                },
              ]}
            />
          ) : (
            <EtatVide titre="Aucun document">
              <p>Importez une politique ou une procédure pour que l'assistant puisse la citer.</p>
            </EtatVide>
          )
        }
      </Resultat>
      {importer && (
        <Import
          remplace={importer.remplace}
          surFermer={() => setImporter(null)}
          surFin={(index) => {
            setImporter(null);
            annoncer(`Document importé. Index : ${ecrireIndex(index)}.`);
            lecture.relire();
          }}
        />
      )}
    </Page>
  );
}

const ecrireIndex = (index: Index) => `${compter(index.documents, "document")}, ${compter(index.fragments, "passage")}`;

function Import({ remplace, surFermer, surFin }: { remplace: DocumentRH | null; surFermer: () => void; surFin: (index: Index) => void }) {
  const { enCours, erreur, lancer } = useAction();
  // Rempli quand le document existe déjà : le remplacement demande un accord.
  const [conflit, setConflit] = useState<{ message: string; formulaire: FormData } | null>(null);

  async function envoyer(formulaire: FormData) {
    surFin(await api.poster<Index>("/api/documents", formulaire));
  }

  if (conflit) {
    return (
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
    );
  }

  return (
    <Dialogue titre={remplace ? `Nouvelle version de « ${remplace.titre} »` : "Importer un document"} surFermer={() => !enCours && surFermer()}>
      <form
        className="formulaire"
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
        <ChampTexte libelle="Fichier" name="fichier" type="file" required accept=".pdf,.docx,.txt" aide="PDF, DOCX ou TXT, 10 Mo au maximum." />
        <ChampTexte libelle="Titre" name="titre" required maxLength={100} defaultValue={remplace?.titre} />
        <ChampListe libelle="Type" name="type_document" options={TYPES_DOCUMENT} defaultValue={remplace?.type_document ?? "politique"} />
        <ChampListe
          libelle="Public"
          name="categorie_personnel"
          aide="Un document réservé aux managers n'est jamais cité à un employé."
          options={Object.fromEntries(CATEGORIES_PERSONNEL.map((categorie) => [categorie, categorie]))}
          defaultValue={remplace?.categorie_personnel ?? "tous"}
        />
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
          <button type="button" className="bouton bouton-secondaire" onClick={surFermer} disabled={enCours}>
            Annuler
          </button>
          <button type="submit" className="bouton" disabled={enCours}>
            {enCours ? "Import et indexation…" : "Importer le document"}
          </button>
        </div>
      </form>
    </Dialogue>
  );
}
