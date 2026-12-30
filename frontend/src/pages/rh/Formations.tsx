import { useDeferredValue, useState } from "react";
import { Link } from "react-router";

import { avecFiltres } from "../../api/client";
import { useLecture } from "../../api/requetes";
import type { SessionFormation } from "../../api/types";
import { ChampListe, ChampTexte } from "../../composants/Champ";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Page } from "../../composants/Page";
import { ecrirePeriode } from "../../outils/dates";
import { compter, MODALITES } from "../../outils/libelles";

const VIDES = { competence: "", modalite: "", date_debut: "", date_fin: "", duree_max_jours: "" };

/** Catalogue des sessions à venir, avec ses filtres. */
export function Formations() {
  const [filtres, setFiltres] = useState(VIDES);
  const lecture = useLecture<{ sessions: SessionFormation[] }>(avecFiltres("/api/formations", useDeferredValue(filtres)));
  const regler = (champ: keyof typeof VIDES) => (e: { target: { value: string } }) => setFiltres({ ...filtres, [champ]: e.target.value });

  return (
    <Page titre="Formations" intro="Les sessions qui n'ont pas encore commencé, de la plus proche à la plus lointaine.">
      <div className="filtres" role="search" aria-label="Filtrer les formations">
        <ChampTexte libelle="Compétence ou titre" type="search" value={filtres.competence} onChange={regler("competence")} />
        <ChampListe libelle="Modalité" vide="Toutes" options={MODALITES} value={filtres.modalite} onChange={regler("modalite")} />
        <ChampTexte libelle="À partir du" type="date" value={filtres.date_debut} onChange={regler("date_debut")} />
        <ChampTexte libelle="Jusqu'au" type="date" value={filtres.date_fin} onChange={regler("date_fin")} />
        <ChampListe
          libelle="Durée"
          vide="Toutes"
          options={{ 1: "1 jour", 2: "2 jours au plus", 3: "3 jours au plus" }}
          value={filtres.duree_max_jours}
          onChange={regler("duree_max_jours")}
        />
      </div>
      <Resultat lecture={lecture}>
        {({ sessions }) =>
          sessions.length ? (
            <>
              <output>{compter(sessions.length, "session")}</output>
              <ul className="grille">
                {sessions.map((session) => (
                  <li key={session.id}>
                    <CarteSession session={session} />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EtatVide titre="Aucune session ne correspond à ces filtres">
              <button type="button" className="bouton bouton-secondaire" onClick={() => setFiltres(VIDES)}>
                Effacer les filtres
              </button>
            </EtatVide>
          )
        }
      </Resultat>
    </Page>
  );
}

function CarteSession({ session }: Readonly<{ session: SessionFormation }>) {
  const complete = session.places_restantes < 1;
  return (
    <article className="carte" data-complete={complete || undefined}>
      <span className="aide">{session.competence}</span>
      <h2>{session.titre}</h2>
      <p>{session.description}</p>
      <dl className="fiche">
        <div>
          <dt>Dates</dt>
          <dd>{ecrirePeriode(session.date_debut, session.date_fin)}</dd>
        </div>
        <div>
          <dt>Durée</dt>
          <dd>{compter(session.duree_jours, "jour")}</dd>
        </div>
        <div>
          <dt>Modalité</dt>
          <dd>{MODALITES[session.modalite]}</dd>
        </div>
        <div>
          <dt>Places</dt>
          <dd>{complete ? "Session complète" : `${session.places_restantes} sur ${session.places}`}</dd>
        </div>
      </dl>
      {session.deja_demandee ? (
        <p className="texte-valide">Vous avez déjà demandé cette session.</p>
      ) : (
        !complete && (
          <Link className="bouton" to={`/demandes/nouvelle?session=${session.id}`} aria-label={`Demander une place : ${session.titre}`}>
            Demander une place
          </Link>
        )
      )}
    </article>
  );
}
