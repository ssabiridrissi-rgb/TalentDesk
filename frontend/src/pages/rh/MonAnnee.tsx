import { useMemo, useState } from "react";
import { useNavigate } from "react-router";

import { api, avecFiltres } from "../../api/client";
import { useControle } from "../../api/controle";
import { useAction, useLecture } from "../../api/requetes";
import type { Calendrier, Demande, Dossier, Etude, Saisie, SousType } from "../../api/types";
import { Carreau } from "../../composants/Carreau";
import { ChampListe, ChampTexte } from "../../composants/Champ";
import { listerJours } from "../../composants/Decision";
import { Anomalies, MesDemandes, useFiltresDemandes } from "../../composants/Demandes";
import { Chargement, EtatVide, MessageErreur, Resultat } from "../../composants/Etats";
import { Legende, marquerAbsences, MurSaisie } from "../../composants/Mur";
import { BarreAction, Bascule, Page, Section } from "../../composants/Page";
import { aujourdhui, decalerMois, ecrirePeriode, finirMois, listerPeriode } from "../../outils/dates";
import { lireChamp } from "../../outils/formulaires";
import { citerValidateur, compter, ecrireDates, majuscule, SOUS_TYPES, viserValidateur } from "../../outils/libelles";
import { trierDates } from "../../outils/listes";

const CONGES = { annuel: SOUS_TYPES.annuel, exceptionnel: SOUS_TYPES.exceptionnel, sans_solde: SOUS_TYPES.sans_solde };
const DEMANDES_VISIBLES = 6;

type Type = "conge" | "teletravail";

function choisirTitre(type: Type, disponible?: number): string {
  if (type === "teletravail") return "Et si vous restiez chez vous ?";
  return disponible === undefined ? "Mon année" : `${compter(disponible, "jour")} à poser.`;
}

/** Ce que donne le contrôle des règles, avant l'envoi. */
function Bilan({ etude, type, sousType }: Readonly<{ etude: Etude | null; type: Type; sousType: SousType }>) {
  if (!etude) return <>Contrôle des règles…</>;
  if (etude.anomalies.length) return <Anomalies etude={etude} />;
  if (type === "teletravail") return <>{compter(etude.nombre_jours, "jour")} de télétravail. Les règles sont respectées.</>;
  const solde = sousType === "annuel" ? `Il vous en restera ${etude.solde_restant.toLocaleString("fr-FR")}.` : "Votre solde ne change pas.";
  return (
    <>
      {compter(etude.nombre_jours, "jour ouvré", "jours ouvrés")}. {solde}
    </>
  );
}

/** Les dernières demandes, puis toutes. `surEffacer` est donné quand un filtre est actif. */
function Suivi({ demandes, surChangement, surEffacer }: Readonly<{ demandes: Demande[]; surChangement: () => void; surEffacer?: () => void }>) {
  const [toutes, setToutes] = useState(false);
  if (!demandes.length && surEffacer)
    return (
      <EtatVide titre="Aucune demande ne correspond à ces filtres">
        <button type="button" className="bouton bouton-secondaire" onClick={surEffacer}>
          Effacer les filtres
        </button>
      </EtatVide>
    );
  if (!demandes.length)
    return (
      <EtatVide titre="Votre mur est encore blanc">
        <p>Touchez un jour pour poser votre premier carreau.</p>
      </EtatVide>
    );
  return (
    <>
      <MesDemandes demandes={toutes ? demandes : demandes.slice(0, DEMANDES_VISIBLES)} surChangement={surChangement} />
      {demandes.length > DEMANDES_VISIBLES && !toutes && (
        <button type="button" className="lien" onClick={() => setToutes(true)}>
          Voir les {demandes.length} demandes
        </button>
      )}
    </>
  );
}

/** L'année sur un seul mur : on pose ses jours, on envoie, on suit ses demandes. */
export function MonAnnee() {
  const naviguer = useNavigate();
  const mois = useMemo(() => {
    // Deux mois passés pour se repérer, puis dix mois à remplir.
    const premier = decalerMois(aujourdhui().slice(0, 7), -2);
    return Array.from({ length: 12 }, (_, n) => decalerMois(premier, n));
  }, []);
  const [visible, setVisible] = useState(aujourdhui().slice(0, 7));
  const dossier = useLecture<Dossier>("/api/dossier");
  const calendrier = useLecture<Calendrier>(`/api/calendrier?date_debut=${mois[0]}-01&date_fin=${finirMois(mois[11])}`);
  const { filtres, champs, actifs, effacer } = useFiltresDemandes();
  const demandes = useLecture<{ demandes: Demande[] }>(avecFiltres("/api/demandes", filtres));

  const [type, setType] = useState<Type>("conge");
  const [sousType, setSousType] = useState<SousType>("annuel");
  const [periode, setPeriode] = useState({ debut: "", fin: "" });
  // true entre le premier et le dernier jour touchés.
  const [ouverte, setOuverte] = useState(false);
  const [jours, setJours] = useState<string[]>([]);
  const [motif, setMotif] = useState("");
  const [envoyee, setEnvoyee] = useState<Demande | null>(null);
  const envoi = useAction();

  const saisie = useMemo<Saisie | null>(() => {
    const commun = motif.trim() ? { motif: motif.trim() } : {};
    if (type === "teletravail") return jours.length ? { type, dates: jours, ...commun } : null;
    return periode.debut && periode.fin ? { type, sous_type: sousType, dates: [periode.debut, periode.fin], ...commun } : null;
  }, [type, sousType, periode, jours, motif]);
  const { etude, erreur, conforme } = useControle(saisie);

  const choisis = useMemo(() => {
    if (type === "teletravail") return new Set(jours);
    const { debut, fin } = periode;
    return new Set(debut && debut <= fin ? listerPeriode(debut, fin).slice(0, 400) : []);
  }, [type, jours, periode]);
  const marques = useMemo(() => marquerAbsences(calendrier.donnees?.absences ?? []), [calendrier.donnees]);

  function toucher(jour: string) {
    setEnvoyee(null);
    envoi.effacerErreur();
    if (type === "teletravail") {
      setJours((avant) => (avant.includes(jour) ? avant.filter((j) => j !== jour) : trierDates([...avant, jour])));
    } else if (ouverte) {
      setPeriode(({ debut }) => (jour < debut ? { debut: jour, fin: debut } : { debut, fin: jour }));
      setOuverte(false);
    } else {
      setPeriode({ debut: jour, fin: jour });
      setOuverte(true);
    }
  }

  function changerPeriode(nouvelle: { debut: string; fin: string }) {
    setEnvoyee(null);
    envoi.effacerErreur();
    setOuverte(false);
    setPeriode(nouvelle);
    if (nouvelle.debut >= aujourdhui()) setVisible(nouvelle.debut.slice(0, 7));
  }

  function effacerSaisie() {
    setPeriode({ debut: "", fin: "" });
    setJours([]);
    setMotif("");
    setOuverte(false);
    setEnvoyee(null);
    envoi.effacerErreur();
  }

  function relire() {
    dossier.relire();
    calendrier.relire();
    demandes.relire();
  }

  function envoyer() {
    void envoi.lancer(async () => {
      const { demande } = await api.poster<{ demande: Demande }>("/api/demandes", saisie);
      effacerSaisie();
      setEnvoyee(demande);
      relire();
    });
  }

  function demander(formulaire: HTMLFormElement) {
    const phrase = lireChamp(new FormData(formulaire), "phrase").trim();
    if (phrase) void naviguer("/assistant", { state: { phrase } });
  }

  const solde = dossier.donnees?.soldes.find((s) => s.type_conge === "annuel");
  const poses = envoyee ? listerJours(envoyee) : [];

  return (
    <Page
      onglet="Mon année"
      titre={choisirTitre(type, solde?.disponible)}
      intro={
        type === "teletravail"
          ? "Touchez les jours du mur à passer en télétravail."
          : "Touchez le premier et le dernier jour de votre congé, directement sur le mur."
      }
      outils={
        <Bascule<Type>
          libelle="Type de demande"
          valeur={type}
          surChoix={(choix) => {
            effacerSaisie();
            setType(choix);
          }}
          options={[
            ["conge", <><Carreau matiere="conge" rang={6} /> Congé</>],
            ["teletravail", <><Carreau matiere="teletravail" rang={7} /> Télétravail</>],
          ]}
        />
      }
      actions={
        <form
          className="phrase"
          onSubmit={(e) => {
            e.preventDefault();
            demander(e.currentTarget);
          }}
        >
          <input name="phrase" aria-label="Votre demande à l'assistant" placeholder="Ou écrivez : « je pars du 5 au 9 avril »" maxLength={2000} autoComplete="off" />
          <button type="submit" className="bouton">
            Demander
          </button>
        </form>
      }
    >
      {calendrier.erreur && <MessageErreur message={calendrier.erreur} surReessayer={calendrier.relire} />}
      {!calendrier.donnees && !calendrier.erreur && <Chargement />}
      {calendrier.donnees && (
        <MurSaisie
          mois={mois}
          visible={visible}
          surMois={setVisible}
          feries={calendrier.donnees.feries}
          marques={marques}
          choisis={choisis}
          matiereChoisie={type}
          poses={poses}
          surChoix={toucher}
        />
      )}
      <Legende />

      <form
        className="precisions"
        aria-label="Préciser la demande"
        onSubmit={(e) => {
          e.preventDefault();
          if (conforme && !envoi.enCours) envoyer();
        }}
      >
        {type === "conge" && (
          <>
            <ChampTexte
              libelle="Premier jour"
              type="date"
              min={aujourdhui()}
              value={periode.debut}
              onChange={({ target: { value: debut } }) => changerPeriode({ debut, fin: !periode.fin || periode.fin < debut ? debut : periode.fin })}
            />
            <ChampTexte
              libelle="Dernier jour"
              type="date"
              min={periode.debut || aujourdhui()}
              value={periode.fin}
              onChange={(e) => changerPeriode({ ...periode, fin: e.target.value })}
            />
            <ChampListe libelle="Type de congé" options={CONGES} value={sousType} onChange={(e) => setSousType(e.target.value as SousType)} />
          </>
        )}
        <ChampTexte
          libelle={sousType === "sans_solde" && type === "conge" ? "Motif" : "Motif (facultatif)"}
          maxLength={500}
          value={motif}
          onChange={(e) => setMotif(e.target.value)}
        />
        {/* Entrée dans un champ envoie la demande, comme le bouton du bas. */}
        <button type="submit" hidden />
      </form>

      <Section titre="Mes demandes" actions={champs}>
        <Resultat lecture={demandes}>
          {({ demandes: liste }) => <Suivi demandes={liste} surChangement={relire} surEffacer={actifs ? effacer : undefined} />}
        </Resultat>
      </Section>

      {envoyee && (
        <BarreAction phrase={`Demande ${envoyee.numero} envoyée`} suite={`Vos carreaux restent en terre crue jusqu'à la réponse ${citerValidateur(envoyee.validateur)}.`}>
          <button type="button" className="lien" onClick={effacerSaisie}>
            Poser d'autres jours
          </button>
        </BarreAction>
      )}
      {saisie && !envoyee && (
        <BarreAction
          phrase={majuscule(type === "teletravail" ? ecrireDates(type, jours) : ecrirePeriode(periode.debut, periode.fin, true))}
          suite={envoi.erreur ?? erreur ?? <Bilan etude={etude} type={type} sousType={sousType} />}
        >
          {conforme && etude && (
            <button type="button" className="bouton" disabled={envoi.enCours} onClick={envoyer}>
              {envoi.enCours ? "Envoi…" : `Envoyer ${viserValidateur(etude.validateur)}`}
            </button>
          )}
          <button type="button" className="lien" onClick={effacerSaisie}>
            Effacer
          </button>
        </BarreAction>
      )}
    </Page>
  );
}
