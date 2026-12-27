import { useMemo, useRef, useState } from "react";

import { api } from "../../api/client";
import { useAction, useLecture } from "../../api/requetes";
import type { Calendrier, Modalite, SaisieSession, SessionFormation } from "../../api/types";
import { useAnnonce } from "../../composants/Annonces";
import { Rangee } from "../../composants/Carreau";
import { ChampListe, ChampLong, ChampTexte } from "../../composants/Champ";
import { EtatVide, Resultat } from "../../composants/Etats";
import { type Marque, MurSaisie } from "../../composants/Mur";
import { Page } from "../../composants/Page";
import { ajouterJours, aujourdhui, decalerMois, ecrirePeriode, estWeekend, listerPeriode } from "../../outils/dates";
import { compter, majuscule, MODALITES } from "../../outils/libelles";

const MOIS_MINIMUM = 5;
const VIDE: SaisieSession = { titre: "", competence: "", description: "", date_debut: "", date_fin: "", modalite: "distance", places: 8 };

/** Le RH ajoute et corrige les sessions du catalogue. Les dates se touchent sur le mur ou s'écrivent. */
export function Sessions() {
  const lecture = useLecture<{ sessions: SessionFormation[] }>("/api/formations");
  const sessions = lecture.donnees?.sessions ?? [];
  // null : nouvelle session.
  const [choisie, setChoisie] = useState<number | null>(null);
  const [saisie, setSaisie] = useState<SaisieSession>(VIDE);
  const [ouverte, setOuverte] = useState(false);
  const [visible, setVisible] = useState(aujourdhui().slice(0, 7));
  const panneau = useRef<HTMLFormElement>(null);
  const { enCours, erreur, lancer, effacerErreur } = useAction();
  const annoncer = useAnnonce();

  const mois = useMemo(() => {
    const premier = aujourdhui().slice(0, 7);
    const dernier = sessions.reduce((max, s) => (s.date_fin > max ? s.date_fin : max), "").slice(0, 7);
    const liste = [premier];
    while (liste.length < 12 && (liste.length < MOIS_MINIMUM || liste[liste.length - 1] < dernier)) liste.push(decalerMois(premier, liste.length));
    return liste;
  }, [sessions]);
  const calendrier = useLecture<Calendrier>(`/api/calendrier?date_debut=${mois[0]}-01&date_fin=${ajouterJours(`${decalerMois(mois[mois.length - 1], 1)}-01`, -1)}`);

  const marques = useMemo(() => {
    const jours = new Map<string, Marque>();
    for (const session of sessions) {
      if (session.id === choisie) continue;
      for (const jour of listerPeriode(session.date_debut, session.date_fin)) {
        if (estWeekend(jour)) continue;
        const texte = [jours.get(jour)?.texte, session.titre].filter(Boolean).join(" et ");
        jours.set(jour, { nature: "formation", statut: "validee", texte });
      }
    }
    return jours;
  }, [sessions, choisie]);
  const choisis = useMemo(
    () => new Set(saisie.date_debut && saisie.date_debut <= saisie.date_fin ? listerPeriode(saisie.date_debut, saisie.date_fin).slice(0, 100) : []),
    [saisie.date_debut, saisie.date_fin],
  );

  function ouvrir(session: SessionFormation | null) {
    setChoisie(session?.id ?? null);
    if (session) {
      const { titre, competence, description, date_debut, date_fin, modalite, places } = session;
      setSaisie({ titre, competence, description, date_debut, date_fin, modalite, places });
      setVisible(date_debut.slice(0, 7));
    } else setSaisie(VIDE);
    setOuverte(false);
    effacerErreur();
    panneau.current?.scrollIntoView({ block: "nearest" });
    panneau.current?.querySelector("input")?.focus();
  }

  const regler = (champ: keyof SaisieSession) => (e: { target: { value: string } }) => setSaisie({ ...saisie, [champ]: e.target.value });

  function toucher(jour: string) {
    if (ouverte && jour >= saisie.date_debut) setSaisie({ ...saisie, date_fin: jour });
    else setSaisie({ ...saisie, date_debut: jour, date_fin: jour });
    setOuverte(!ouverte || jour < saisie.date_debut);
  }

  function enregistrer() {
    void lancer(async () => {
      const corps = { ...saisie, titre: saisie.titre.trim(), competence: saisie.competence.trim(), description: saisie.description.trim(), places: Number(saisie.places) };
      if (choisie) await api.modifier(`/api/formations/${choisie}`, corps);
      else await api.poster("/api/formations", corps);
      annoncer(choisie ? "Session enregistrée." : "Session ajoutée au catalogue.");
      if (!choisie) setSaisie(VIDE);
      setOuverte(false);
      lecture.relire();
    });
  }

  return (
    <Page onglet="Sessions" titre="Sessions de formation" intro="Touchez le premier et le dernier jour sur le mur pour fixer les dates.">
      <MurSaisie
        mois={mois}
        visible={visible}
        surMois={setVisible}
        feries={calendrier.donnees?.feries ?? []}
        marques={marques}
        choisis={choisis}
        matiereChoisie="formation"
        superposer
        surChoix={toucher}
      />
      <div className="deux-colonnes colonnes-panneau">
        <Resultat lecture={lecture}>
          {({ sessions }) =>
            sessions.length ? (
              <ul className="demandes demandes-serrees" aria-label="Sessions à venir">
                {sessions.map((session) => (
                  <li key={session.id}>
                    <button type="button" className="demande ligne-session" aria-pressed={session.id === choisie} onClick={() => ouvrir(session)}>
                      <strong>{majuscule(ecrirePeriode(session.date_debut, session.date_fin))}</strong>
                      <span className="demande-texte">
                        <strong>{session.titre}</strong>
                        <span>
                          {MODALITES[session.modalite]}, {compter(session.duree_jours, "jour")}
                        </span>
                      </span>
                      <span>
                        <Rangee plein={session.places - session.places_restantes} total={session.places} matiere="formation" reste="ouvre" />
                        <span className="aide">
                          {session.places_restantes < 1
                            ? `Complet, ${session.places} places`
                            : `${compter(session.places - session.places_restantes, "place prise", "places prises")} sur ${session.places}`}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EtatVide titre="Aucune session à venir">
                <p>Ajoutez une session pour que les employés puissent la demander.</p>
              </EtatVide>
            )
          }
        </Resultat>
        <div className="colonne-collee">
          {choisie !== null && (
            <button type="button" className="bouton bouton-secondaire" onClick={() => ouvrir(null)}>
              Ajouter une session
            </button>
          )}
          <form
            ref={panneau}
            className="panneau formulaire"
            aria-label={choisie ? "Modifier la session" : "Nouvelle session"}
            onSubmit={(e) => {
              e.preventDefault();
              if (!enCours) enregistrer();
            }}
          >
            <h2>{choisie ? sessions.find((s) => s.id === choisie)?.titre : "Nouvelle session"}</h2>
            <ChampTexte libelle="Titre" required maxLength={100} value={saisie.titre} onChange={regler("titre")} />
            <ChampTexte libelle="Compétence" required maxLength={100} value={saisie.competence} onChange={regler("competence")} />
            <ChampLong libelle="Description (facultative)" maxLength={500} value={saisie.description} onChange={regler("description")} />
            <div className="champs-cote-a-cote">
              <ChampTexte
                libelle="Premier jour"
                type="date"
                required
                min={choisie ? undefined : aujourdhui()}
                value={saisie.date_debut}
                onChange={({ target: { value } }) => {
                  setSaisie({ ...saisie, date_debut: value, date_fin: saisie.date_fin < value ? value : saisie.date_fin });
                  setOuverte(false);
                }}
              />
              <ChampTexte libelle="Dernier jour" type="date" required min={saisie.date_debut} value={saisie.date_fin} onChange={regler("date_fin")} />
            </div>
            <div className="champs-cote-a-cote">
              <ChampListe libelle="Modalité" options={MODALITES} value={saisie.modalite} onChange={(e) => setSaisie({ ...saisie, modalite: e.target.value as Modalite })} />
              <ChampTexte libelle="Places" type="number" required min={1} step={1} value={saisie.places} onChange={regler("places")} />
            </div>
            {erreur && (
              <p className="texte-erreur" role="alert">
                {erreur}
              </p>
            )}
            <button type="submit" className="bouton" disabled={enCours}>
              {enCours ? "Enregistrement…" : choisie ? "Enregistrer la session" : "Ajouter la session"}
            </button>
          </form>
        </div>
      </div>
    </Page>
  );
}
