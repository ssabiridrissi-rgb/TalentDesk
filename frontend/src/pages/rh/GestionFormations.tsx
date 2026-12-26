import { useState } from "react";

import { api } from "../../api/client";
import { useAction, useLecture } from "../../api/requetes";
import type { Modalite, SaisieSession, SessionFormation } from "../../api/types";
import { useAnnonce } from "../../composants/Annonces";
import { ChampListe, ChampLong, ChampTexte } from "../../composants/Champ";
import { Dialogue } from "../../composants/Dialogue";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page } from "../../composants/Page";
import { Tableau } from "../../composants/Tableau";
import { aujourdhui, ecrirePeriode } from "../../outils/dates";
import { compter, MODALITES } from "../../outils/libelles";

/** Le RH ajoute et corrige les sessions du catalogue. */
export function GestionFormations() {
  const lecture = useLecture<{ sessions: SessionFormation[] }>("/api/formations");
  const [ouverte, setOuverte] = useState<SessionFormation | "nouvelle" | null>(null);
  return (
    <Page
      titre="Sessions de formation"
      actions={
        <button type="button" className="bouton" onClick={() => setOuverte("nouvelle")}>
          Ajouter une session
        </button>
      }
    >
      <Resultat lecture={lecture}>
        {({ sessions }) =>
          sessions.length ? (
            <Tableau
              legende="Sessions à venir"
              lignes={sessions}
              cle={(s) => s.id}
              colonnes={[
                { titre: "Titre", valeur: (s) => s.titre },
                { titre: "Compétence", valeur: (s) => s.competence },
                { titre: "Dates", valeur: (s) => ecrirePeriode(s.date_debut, s.date_fin) },
                { titre: "Durée", valeur: (s) => compter(s.duree_jours, "jour") },
                { titre: "Modalité", valeur: (s) => MODALITES[s.modalite] },
                { titre: "Places libres", valeur: (s) => `${s.places_restantes} sur ${s.places}`, nombre: true },
                {
                  titre: "Action",
                  valeur: (s) => (
                    <button type="button" className="lien" aria-label={`Modifier ${s.titre}`} onClick={() => setOuverte(s)}>
                      Modifier
                    </button>
                  ),
                },
              ]}
            />
          ) : (
            <EtatVide titre="Aucune session à venir">
              <p>Ajoutez une session pour que les employés puissent la demander.</p>
            </EtatVide>
          )
        }
      </Resultat>
      {ouverte && (
        <FormulaireSession
          session={ouverte === "nouvelle" ? null : ouverte}
          surFermer={() => setOuverte(null)}
          surEnregistrement={() => {
            setOuverte(null);
            lecture.relire();
          }}
        />
      )}
    </Page>
  );
}

function FormulaireSession({
  session,
  surFermer,
  surEnregistrement,
}: {
  session: SessionFormation | null;
  surFermer: () => void;
  surEnregistrement: () => void;
}) {
  const { enCours, erreur, lancer } = useAction();
  const annoncer = useAnnonce();
  const [debut, setDebut] = useState(session?.date_debut ?? "");

  function enregistrer(formulaire: HTMLFormElement) {
    const lire = new FormData(formulaire);
    const texte = (champ: string) => String(lire.get(champ)).trim();
    const saisie: SaisieSession = {
      titre: texte("titre"),
      competence: texte("competence"),
      description: texte("description"),
      date_debut: debut,
      date_fin: texte("date_fin"),
      modalite: texte("modalite") as Modalite,
      places: Number(texte("places")),
    };
    void lancer(async () => {
      if (session) await api.modifier(`/api/formations/${session.id}`, saisie);
      else await api.poster("/api/formations", saisie);
      annoncer(session ? "Session enregistrée." : "Session ajoutée au catalogue.");
      surEnregistrement();
    });
  }

  return (
    <Dialogue titre={session ? `Modifier « ${session.titre} »` : "Ajouter une session"} surFermer={() => !enCours && surFermer()}>
      <form
        className="formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          if (!enCours) enregistrer(e.currentTarget);
        }}
      >
        <ChampTexte libelle="Titre" name="titre" required maxLength={100} defaultValue={session?.titre} />
        <ChampTexte libelle="Compétence" name="competence" required maxLength={100} defaultValue={session?.competence} />
        <ChampLong libelle="Description (facultative)" name="description" maxLength={500} defaultValue={session?.description} />
        <div className="champs-cote-a-cote">
          <ChampTexte
            libelle="Premier jour"
            type="date"
            required
            min={session ? undefined : aujourdhui()}
            value={debut}
            onChange={(e) => setDebut(e.target.value)}
          />
          <ChampTexte libelle="Dernier jour" name="date_fin" type="date" required min={debut} defaultValue={session?.date_fin} />
        </div>
        <ChampListe libelle="Modalité" name="modalite" options={MODALITES} defaultValue={session?.modalite ?? "distance"} />
        <ChampTexte libelle="Nombre de places" name="places" type="number" required min={1} step={1} defaultValue={session?.places ?? 10} />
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
            {enCours ? "Enregistrement…" : session ? "Enregistrer la session" : "Ajouter la session"}
          </button>
        </div>
      </form>
    </Dialogue>
  );
}
