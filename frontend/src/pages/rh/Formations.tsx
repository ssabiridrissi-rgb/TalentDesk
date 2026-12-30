import { useDeferredValue, useMemo, useState } from "react";
import { Link } from "react-router";

import { api, avecFiltres } from "../../api/client";
import { useControle } from "../../api/controle";
import { useLecture } from "../../api/requetes";
import type { Demande, Saisie, SessionFormation } from "../../api/types";
import { useAnnonce } from "../../composants/Annonces";
import { Carreau, Rangee } from "../../composants/Carreau";
import { ChampListe, ChampTexte } from "../../composants/Champ";
import { Anomalies } from "../../composants/Demandes";
import { Confirmation } from "../../composants/Dialogue";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page } from "../../composants/Page";
import { ecrireAnneeSiAutre, ecrirePeriode, listerPeriode, nommerMois, versDate } from "../../outils/dates";
import { compter, MODALITES, viserValidateur } from "../../outils/libelles";

const VIDES = { competence: "", modalite: "", date_debut: "", date_fin: "", duree_max_jours: "" };

/** Catalogue des sessions à venir. Un carreau par jour de formation, et un par place. */
export function Formations() {
  const [filtres, setFiltres] = useState(VIDES);
  const [choisie, setChoisie] = useState<SessionFormation | null>(null);
  const lecture = useLecture<{ sessions: SessionFormation[] }>(avecFiltres("/api/formations", useDeferredValue(filtres)));
  const regler = (champ: keyof typeof VIDES) => (e: { target: { value: string } }) => setFiltres({ ...filtres, [champ]: e.target.value });
  const nombre = lecture.donnees?.sessions.length;

  return (
    <Page
      onglet="Formations"
      titre={nombre ? compter(nombre, "formation vous attend.", "formations vous attendent.") : "Formations"}
      intro="Les premiers carreaux montrent les jours, les petits montrent les places. Une place bleue est déjà prise."
      outils={
        <div className="filtres" role="search" aria-label="Filtrer les formations">
          <ChampTexte libelle="Compétence ou titre" type="search" placeholder="Python, Excel, vente" value={filtres.competence} onChange={regler("competence")} />
          <ChampListe libelle="Modalité" vide="Partout" options={MODALITES} value={filtres.modalite} onChange={regler("modalite")} />
          <ChampListe
            libelle="Durée"
            vide="Toutes durées"
            options={{ 1: "1 jour", 2: "2 jours au plus", 3: "3 jours au plus" }}
            value={filtres.duree_max_jours}
            onChange={regler("duree_max_jours")}
          />
          <ChampTexte libelle="À partir du" type="date" value={filtres.date_debut} onChange={regler("date_debut")} />
          <ChampTexte libelle="Jusqu'au" type="date" value={filtres.date_fin} onChange={regler("date_fin")} />
        </div>
      }
    >
      <Resultat lecture={lecture}>
        {({ sessions }) =>
          sessions.length ? (
            <ul className="catalogue">
              {sessions.map((session) => (
                <li key={session.id}>
                  <CarteSession session={session} surDemande={() => setChoisie(session)} />
                </li>
              ))}
            </ul>
          ) : (
            <EtatVide titre="Aucune session ne correspond à ces filtres">
              <button type="button" className="bouton bouton-secondaire" onClick={() => setFiltres(VIDES)}>
                Effacer les filtres
              </button>
            </EtatVide>
          )
        }
      </Resultat>
      {choisie && <Inscription session={choisie} surFermer={() => setChoisie(null)} surEnvoi={lecture.relire} />}
    </Page>
  );
}

export const decrirePlaces = ({ places, places_restantes }: Pick<SessionFormation, "places" | "places_restantes">) =>
  places_restantes < 1 ? `Aucune place libre sur ${places}` : `${compter(places_restantes, "place libre", "places libres")} sur ${places}`;

function CarteSession({ session, surDemande }: Readonly<{ session: SessionFormation; surDemande: () => void }>) {
  const complete = session.places_restantes < 1;
  const { date_debut, date_fin, deja_demandee } = session;
  const libre = complete ? "repos" : "formation";
  const matiere = deja_demandee ? "attente-formation" : libre;
  return (
    <article className="session" aria-label={session.titre}>
      <div className="session-jours">
        {listerPeriode(date_debut, date_fin).map((jour, n) => (
          <Carreau key={jour} matiere={matiere} rang={session.id + n}>
            <span className="puce">{versDate(jour).getDate()}</span>
          </Carreau>
        ))}
        <strong aria-hidden="true">
          {nommerMois(date_debut)}
          {ecrireAnneeSiAutre(date_debut)}
        </strong>
        <span className="masque">{ecrirePeriode(date_debut, date_fin)}</span>
      </div>
      <h2>{session.titre}</h2>
      <p className="aide">
        {MODALITES[session.modalite]}, {compter(session.duree_jours, "jour")}. {session.description}
      </p>
      <div className="session-pied">
        <div>
          <Rangee plein={session.places - session.places_restantes} total={session.places} matiere="formation" reste="ouvre" />
          <p>{decrirePlaces(session)}</p>
        </div>
        {deja_demandee && (
          <span className="statut" data-statut="en_attente">
            Déjà demandée
          </span>
        )}
        {complete && !deja_demandee && <span className="statut">Complet</span>}
        {!complete && !deja_demandee && (
          <button type="button" className="bouton bouton-secondaire" onClick={surDemande}>
            Demander<span className="masque"> une place : {session.titre}</span>
          </button>
        )}
      </div>
    </article>
  );
}

function Inscription({ session, surFermer, surEnvoi }: Readonly<{ session: SessionFormation; surFermer: () => void; surEnvoi: () => void }>) {
  const saisie = useMemo<Saisie>(() => ({ type: "formation", session_id: session.id, dates: [] }), [session.id]);
  const { etude, erreur, conforme } = useControle(saisie);
  const [motif, setMotif] = useState("");
  const annoncer = useAnnonce();
  return (
    <Confirmation
      titre={session.titre}
      action={etude ? `Envoyer ${viserValidateur(etude.validateur)}` : "Envoyer la demande"}
      retour="Fermer"
      bloquee={!conforme}
      surFermer={surFermer}
      surConfirmer={async () => {
        const { demande } = await api.poster<{ demande: Demande }>("/api/demandes", { ...saisie, ...(motif.trim() && { motif: motif.trim() }) });
        annoncer(`Demande ${demande.numero} envoyée ${viserValidateur(demande.validateur)}.`);
        surEnvoi();
      }}
    >
      <p>
        {MODALITES[session.modalite]}, {ecrirePeriode(session.date_debut, session.date_fin, true)}. {decrirePlaces(session)}.
      </p>
      <output>
        {!etude && !erreur && <p>Contrôle des règles…</p>}
        {erreur && <p className="texte-erreur">{erreur}</p>}
        {etude && (conforme ? <p className="texte-valide">Toutes les règles sont respectées.</p> : <Anomalies etude={etude} />)}
      </output>
      {conforme && <ChampTexte libelle="Motif (facultatif)" maxLength={500} value={motif} onChange={(e) => setMotif(e.target.value)} />}
      {conforme && (
        <p className="aide">
          Vous suivrez la réponse dans <Link to="/annee">Mon année</Link>.
        </p>
      )}
    </Confirmation>
  );
}
