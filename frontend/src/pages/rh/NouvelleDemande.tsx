import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { api } from "../../api/client";
import { lireMessage, useLecture } from "../../api/requetes";
import type { Calendrier, Demande, Etude, Saisie, SessionFormation, SousType, TypeDemande } from "../../api/types";
import { useAnnonce } from "../../composants/Annonces";
import { ChampListe, ChampLong, ChampTexte, ChoixUnique } from "../../composants/Champ";
import { Confirmation } from "../../composants/Dialogue";
import { ChoixMois, GrilleMois, Legende } from "../../composants/GrilleMois";
import { Page, Section } from "../../composants/Page";
import { ajouterJours, aujourdhui, decalerMois, ecrirePeriode, listerPeriode } from "../../outils/dates";
import { compter, ecrireDates, SOUS_TYPES, TYPES_DEMANDE } from "../../outils/libelles";
import { avecCles, trierDates } from "../../outils/listes";
import { marquerAbsences } from "./Calendrier";

const CONGES: Partial<Record<SousType, string>> = {
  annuel: SOUS_TYPES.annuel,
  exceptionnel: SOUS_TYPES.exceptionnel,
  sans_solde: SOUS_TYPES.sans_solde,
};
const ATTESTATIONS: Partial<Record<SousType, string>> = { travail: SOUS_TYPES.travail, salaire: SOUS_TYPES.salaire };

/**
 * Formulaire de demande et simulateur d'absence.
 * À chaque changement, le backend recalcule la demande sans rien créer : les règles restent à un seul endroit.
 */
export function NouvelleDemande() {
  const [parametres] = useSearchParams();
  const sessionChoisie = parametres.get("session") ?? "";
  const typeDemande = parametres.get("type");
  const [type, setType] = useState<TypeDemande>(
    sessionChoisie ? "formation" : typeDemande && typeDemande in TYPES_DEMANDE ? (typeDemande as TypeDemande) : "conge",
  );
  const [conge, setConge] = useState<SousType>("annuel");
  const [attestation, setAttestation] = useState<SousType>("travail");
  const [debut, setDebut] = useState("");
  const [fin, setFin] = useState("");
  const [jours, setJours] = useState<string[]>([]);
  const [session, setSession] = useState(sessionChoisie);
  const [motif, setMotif] = useState("");
  const [mois, setMois] = useState(aujourdhui().slice(0, 7));
  const [aConfirmer, setAConfirmer] = useState<{ saisie: Saisie; etude: Etude } | null>(null);
  const [incomplet, setIncomplet] = useState(false);
  const annoncer = useAnnonce();
  const naviguer = useNavigate();

  const calendrier = useLecture<Calendrier>(
    type === "conge" || type === "teletravail"
      ? `/api/calendrier?date_debut=${mois}-01&date_fin=${ajouterJours(`${decalerMois(mois, 1)}-01`, -1)}`
      : null,
  );
  const formations = useLecture<{ sessions: SessionFormation[] }>(type === "formation" ? "/api/formations" : null);

  const saisie = useMemo<Saisie | null>(() => {
    const commun = motif.trim() ? { motif: motif.trim() } : {};
    if (type === "conge") return debut && fin ? { type, sous_type: conge, dates: [debut, fin], ...commun } : null;
    if (type === "teletravail") return jours.length ? { type, dates: trierDates(jours), ...commun } : null;
    if (type === "formation") return session ? { type, session_id: Number(session), dates: [], ...commun } : null;
    return { type, sous_type: attestation, dates: [], ...commun };
  }, [type, conge, attestation, debut, fin, jours, session, motif]);

  const controle = useControle(saisie);
  const choisis = useMemo(
    () => new Set(type === "teletravail" ? jours : debut && fin && debut <= fin ? listerPeriode(debut, fin).slice(0, 400) : []),
    [type, jours, debut, fin],
  );

  async function verifierPuisConfirmer() {
    setIncomplet(!saisie);
    if (!saisie) return;
    // La dernière étude peut dater d'avant la dernière frappe : on la refait avant de montrer le récapitulatif.
    const etude = await controle.refaire();
    if (etude && !etude.anomalies.length) setAConfirmer({ saisie, etude });
  }

  const sessionRetenue = formations.donnees?.sessions.find((s) => s.id === Number(session));
  const nom = type === "formation" ? `Formation « ${sessionRetenue?.titre ?? ""} »` : saisie?.sous_type ? SOUS_TYPES[saisie.sous_type] : TYPES_DEMANDE[type];

  return (
    <Page titre="Faire une demande" intro="Les règles sont contrôlées pendant la saisie. Rien n'est envoyé avant votre confirmation.">
      <form
        className="deux-colonnes"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void verifierPuisConfirmer();
        }}
      >
        <div className="formulaire">
          <ChoixUnique
            libelle="Type de demande"
            nom="type"
            options={TYPES_DEMANDE}
            valeur={type}
            surChoix={(choix) => {
              setType(choix);
              setIncomplet(false);
            }}
          />
          {type === "conge" && (
            <>
              <ChampListe libelle="Type de congé" options={CONGES} value={conge} onChange={(e) => setConge(e.target.value as SousType)} />
              <div className="champs-cote-a-cote">
                <ChampTexte
                  libelle="Premier jour"
                  type="date"
                  min={aujourdhui()}
                  value={debut}
                  onChange={(e) => {
                    const jour = e.target.value;
                    setDebut(jour);
                    if (!fin || fin < jour) setFin(jour);
                    if (jour >= aujourdhui()) setMois(jour.slice(0, 7));
                  }}
                  erreur={incomplet && !debut ? "Choisissez le premier jour." : null}
                />
                <ChampTexte
                  libelle="Dernier jour"
                  type="date"
                  min={debut || aujourdhui()}
                  value={fin}
                  onChange={(e) => setFin(e.target.value)}
                  erreur={incomplet && !fin ? "Choisissez le dernier jour." : null}
                />
              </div>
            </>
          )}
          {type === "attestation" && (
            <ChampListe
              libelle="Document"
              options={ATTESTATIONS}
              value={attestation}
              onChange={(e) => setAttestation(e.target.value as SousType)}
            />
          )}
          {type === "formation" && (
            <ChampListe
              libelle="Session"
              vide={formations.enCours ? "Chargement…" : "Choisir une session"}
              options={Object.fromEntries((formations.donnees?.sessions ?? []).map((s) => [s.id, `${s.titre}, ${ecrirePeriode(s.date_debut, s.date_fin)}`]))}
              value={session}
              onChange={(e) => setSession(e.target.value)}
              erreur={formations.erreur ?? (incomplet && !session ? "Choisissez une session." : null)}
            />
          )}
          {(type === "conge" || type === "teletravail") && (
            <div className="champ">
              {type === "teletravail" && <p>Cliquez sur les jours souhaités dans le calendrier.</p>}
              <ChoixMois mois={mois} surChoix={setMois} />
              <GrilleMois
                mois={mois}
                feries={calendrier.donnees?.feries}
                marques={marquerAbsences(calendrier.donnees?.absences ?? [])}
                choisis={choisis}
                surChoix={
                  type === "teletravail"
                    ? (jour) => setJours((avant) => (avant.includes(jour) ? avant.filter((j) => j !== jour) : [...avant, jour]))
                    : undefined
                }
              />
              <Legende />
              {type === "teletravail" && (
                <output>
                  {jours.length ? `Jours choisis : ${ecrireDates("teletravail", trierDates(jours))}` : "Aucun jour choisi."}
                </output>
              )}
              {incomplet && type === "teletravail" && !jours.length && (
                <p className="texte-erreur" role="alert">
                  Choisissez au moins un jour.
                </p>
              )}
              {calendrier.erreur && <p className="texte-erreur">{calendrier.erreur}</p>}
            </div>
          )}
          <ChampLong
            libelle={type === "attestation" || (type === "conge" && conge === "sans_solde") ? "Motif" : "Motif (facultatif)"}
            value={motif}
            maxLength={500}
            onChange={(e) => setMotif(e.target.value)}
          />
        </div>

        <aside className="recapitulatif carte" aria-label="Récapitulatif">
          <Section titre="Récapitulatif">
            <div aria-live="polite" aria-busy={controle.enCours}>
              {!saisie && <p>Complétez le formulaire pour voir les jours décomptés et les règles à respecter.</p>}
              {saisie && !controle.etude && !controle.erreur && <p>Contrôle des règles…</p>}
              {saisie && controle.erreur && <p className="texte-erreur">{controle.erreur}</p>}
              {saisie && controle.etude && <Bilan type={type} etude={controle.etude} />}
            </div>
          </Section>
          <button type="submit" className="bouton">
            Envoyer la demande
          </button>
        </aside>
      </form>

      {aConfirmer && (
        <Confirmation
          titre="Envoyer cette demande ?"
          action="Envoyer la demande"
          retour="Modifier"
          surFermer={() => setAConfirmer(null)}
          surConfirmer={async () => {
            const { demande } = await api.poster<{ demande: Demande }>("/api/demandes", aConfirmer.saisie);
            annoncer(`Demande ${demande.numero} envoyée. Validation par : ${demande.validateur}.`);
            naviguer("/demandes");
          }}
        >
          <p>
            <strong>{nom}</strong>
            {aConfirmer.saisie.dates.length > 0 && `, ${ecrireDates(type, aConfirmer.saisie.dates)}`}
            {type === "formation" && sessionRetenue && `, ${ecrirePeriode(sessionRetenue.date_debut, sessionRetenue.date_fin)}`}
          </p>
          <Bilan type={type} etude={aConfirmer.etude} />
        </Confirmation>
      )}
    </Page>
  );
}

function Bilan({ type, etude }: Readonly<{ type: TypeDemande; etude: Etude }>) {
  return (
    <>
      <dl className="fiche">
        {type !== "attestation" && (
          <div>
            <dt>Jours décomptés</dt>
            <dd>{compter(etude.nombre_jours, "jour")}</dd>
          </div>
        )}
        {type === "conge" && (
          <div>
            <dt>Solde après validation</dt>
            <dd>{compter(etude.solde_restant, "jour")}</dd>
          </div>
        )}
        <div>
          <dt>Validation par</dt>
          <dd>{etude.validateur}</dd>
        </div>
      </dl>
      {etude.anomalies.length ? (
        <div className="anomalies">
          <p>
            <strong>À corriger avant l'envoi</strong>
          </p>
          <ul>
            {avecCles(etude.anomalies, (anomalie) => anomalie.message).map(({ cle, element: anomalie }) => (
              <li key={cle}>{anomalie.message}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="texte-valide">Toutes les règles sont respectées.</p>
      )}
    </>
  );
}

/** Demande au backend d'étudier la saisie, un court instant après la dernière frappe. */
function useControle(saisie: Saisie | null) {
  const [etude, setEtude] = useState<Etude | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const numero = useRef(0);

  async function etudier(): Promise<Etude | null> {
    if (!saisie) return null;
    // Seule la dernière question compte : une réponse lente à une ancienne saisie est ignorée.
    const actuel = ++numero.current;
    setEnCours(true);
    try {
      const reponse = await api.poster<Etude>("/api/demandes/verifier", saisie);
      if (actuel !== numero.current) return null;
      setEtude(reponse);
      setErreur(null);
      return reponse;
    } catch (e) {
      if (actuel !== numero.current) return null;
      setEtude(null);
      setErreur(lireMessage(e));
      return null;
    } finally {
      if (actuel === numero.current) setEnCours(false);
    }
  }

  useEffect(() => {
    numero.current++;
    setEtude(null);
    setErreur(null);
    if (!saisie) return;
    const minuteur = setTimeout(() => void etudier(), 300);
    return () => clearTimeout(minuteur);
  }, [saisie]);

  return { etude, erreur, enCours, refaire: etudier };
}
