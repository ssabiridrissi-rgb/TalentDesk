import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";

import { api } from "../../api/client";
import { lireMessage, useLecture } from "../../api/requetes";
import type { Activite, Calendrier, Confirmation, Conversation, Dossier, ReponseAssistant, ResumeConversation, Source } from "../../api/types";
import { Rangee } from "../../composants/Carreau";
import { listerJours } from "../../composants/Decision";
import { Chargement, MessageErreur, Resultat } from "../../composants/Etats";
import { ChoixMois, marquerAbsences, MurMois } from "../../composants/Mur";
import { aujourdhui, ecrireMoment, finirMois } from "../../outils/dates";
import { compter, nommerEtape } from "../../outils/libelles";
import { Etape, Feuille, Message, Question } from "./Message";

const LONGUEUR_MAX = 2000;
const EXEMPLES = [
  "Combien de jours de congé me reste-t-il ?",
  "Quel est le préavis pour une semaine de congé ?",
  "Quelles formations en Python sont disponibles ?",
  "J'ai besoin d'une attestation de travail pour un dossier de location.",
];

const SANS_DETAIL = { sources: [], outils: [], confirmation: null, confirmation_etat: null, duree_ms: null };

/** Réponse attendue : la conversation concernée et le texte envoyé, s'il y en a un. */
type Envoi = { conversation: string | null; texte: string | null };

/** Discussion avec l'assistant RH. L'adresse garde la conversation ouverte. */
export function Assistant() {
  const [parametres, setParametres] = useSearchParams();
  const ouverte = parametres.get("conversation");
  const liste = useLecture<{ conversations: ResumeConversation[] }>("/api/conversations");
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [erreurLecture, setErreurLecture] = useState<string | null>(null);
  const [essai, setEssai] = useState(0);
  const [envoi, setEnvoi] = useState<Envoi | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [texte, setTexte] = useState("");
  const [source, setSource] = useState<Source | null>(null);
  const { etapes, suivre } = useActivite();
  const fil = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLTextAreaElement>(null);

  // Une réponse peut arriver après 100 secondes : on vérifie alors ce que la personne regarde encore.
  const affichee = useRef<string | null>(ouverte);
  affichee.current = ouverte;
  const presente = useRef(true);
  useEffect(() => {
    presente.current = true;
    return () => {
      presente.current = false;
    };
  }, []);

  const lue = conversation?.id ?? null;
  const actuelle = lue === ouverte ? conversation : null;
  useEffect(() => {
    setErreurLecture(null);
    if (!ouverte || actuelle) return;
    const arret = new AbortController();
    api
      .lire<Conversation>(`/api/conversations/${encodeURIComponent(ouverte)}`, arret.signal)
      .then((lue) => !arret.signal.aborted && setConversation(lue))
      .catch((e) => !arret.signal.aborted && setErreurLecture(lireMessage(e)));
    return () => arret.abort();
  }, [ouverte, essai]);

  const messages = actuelle?.messages ?? [];
  const enAttente = envoi?.conversation === ouverte;
  useEffect(() => {
    // La dernière question reste en haut : on lit la réponse dans l'ordre, sans remonter.
    const dernier = fil.current?.lastElementChild;
    const precedent = dernier?.previousElementSibling;
    (precedent?.matches(".question") ? precedent : dernier)?.scrollIntoView({ block: "start" });
  }, [messages.length, enAttente, etapes.length]);

  // Une phrase écrite sur « Mon année » arrive avec la page : on l'envoie une seule fois.
  const { state } = useLocation();
  const naviguer = useNavigate();
  const recue = useRef(false);
  useEffect(() => {
    if (!state?.phrase || recue.current) return;
    recue.current = true;
    naviguer("/assistant", { replace: true, state: null });
    envoyerTexte(state.phrase);
  }, [state]);

  /** Envoie une phrase ou une confirmation, puis relit la conversation complète. */
  async function envoyer(route: string, corps: object, phrase: string | null): Promise<void> {
    if (envoi) return;
    const depart = ouverte;
    setEnvoi({ conversation: depart, texte: phrase });
    setSource(null);
    setErreur(null);
    const arreter = await suivre();
    try {
      const reponse = await api.poster<ReponseAssistant>(route, { conversation_id: depart, ...corps });
      // Relire met aussi à jour les anciennes confirmations. Si la lecture échoue, la réponse reçue suffit :
      // il ne faut surtout pas proposer de renvoyer une phrase déjà traitée.
      const complete = await api
        .lire<Conversation>(`/api/conversations/${encodeURIComponent(reponse.conversation_id)}`)
        .catch(() => ({
          id: reponse.conversation_id,
          titre: actuelle?.titre ?? phrase ?? "",
          messages: [
            ...messages.map((m) => ({ ...m, confirmation_etat: null })),
            ...(phrase ? [{ ...reponse.message, id: -reponse.message.id, auteur: "employe" as const, texte: phrase, ...SANS_DETAIL }] : []),
            reponse.message,
          ],
        }));
      if (!presente.current) return;
      liste.relire();
      if (affichee.current !== depart) {
        // La personne lit autre chose : on met seulement à jour la copie déjà ouverte de cette conversation.
        setConversation((copie) => (copie?.id === complete.id ? complete : copie));
        return;
      }
      setConversation(complete);
      if (!depart) setParametres({ conversation: complete.id }, { replace: true });
    } catch (e) {
      if (!presente.current) return;
      if (affichee.current === depart) {
        setErreur(lireMessage(e));
        // Rien n'a été enregistré : la phrase revient dans le champ, sans effacer ce qui y est déjà.
        if (phrase) setTexte((nouveau) => nouveau || phrase);
      }
    } finally {
      arreter();
      if (presente.current) setEnvoi(null);
    }
  }

  function envoyerTexte(phrase: string) {
    const propre = phrase.trim();
    if (!propre || envoi) return;
    setTexte("");
    void envoyer("/api/assistant/messages", { message: propre }, propre);
  }

  function repondre(confirmation: Confirmation, accepte: boolean) {
    void envoyer("/api/assistant/confirmations", { confirmation_id: confirmation.id, accepte }, null);
  }

  function ouvrir(id: string | null) {
    setErreur(null);
    setSource(null);
    setParametres(id ? { conversation: id } : {});
    if (!id) champ.current?.focus();
  }

  // La dernière demande préparée se voit sur le mur, en terre crue, avant même d'être envoyée.
  const preparee = messages.findLast((m) => m.confirmation);

  return (
    <div className="assistant">
      <title>Assistant · TalentDesk</title>
      <section className="echange" aria-label="Discussion">
        <div className="echange-outils">
          <button type="button" className="bouton bouton-secondaire" onClick={() => ouvrir(null)}>
            Nouvelle conversation
          </button>
          <details className="conversations" key={ouverte}>
            <summary>Conversations gardées</summary>
            <Resultat lecture={liste}>
              {({ conversations }) =>
                conversations.length ? (
                  <ul>
                    {conversations.map(({ id, titre, modifiee_le }) => (
                      <li key={id}>
                        <button type="button" aria-current={id === ouverte || undefined} onClick={() => ouvrir(id)}>
                          <strong>{titre}</strong>
                          <span>{ecrireMoment(modifiee_le)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Vos conversations seront gardées ici.</p>
                )
              }
            </Resultat>
          </details>
        </div>

        <div className="messages">
          {ouverte || enAttente ? (
            <h1 className="masque" tabIndex={-1}>
              {actuelle?.titre ?? "Assistant"}
            </h1>
          ) : (
            <div className="invitation">
              <h1 tabIndex={-1}>Que voulez-vous faire ?</h1>
              <p>Posez une question ou décrivez votre demande. Rien n'est créé sans votre accord.</p>
              <ul>
                {EXEMPLES.map((exemple) => (
                  <li key={exemple}>
                    <button type="button" className="bouton bouton-secondaire" disabled={envoi !== null} onClick={() => envoyerTexte(exemple)}>
                      {exemple}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {erreurLecture && <MessageErreur message={erreurLecture} surReessayer={() => setEssai((n) => n + 1)} />}
          {ouverte && !actuelle && !erreurLecture && <Chargement texte="Ouverture de la conversation" />}
          <div ref={fil} role="log" aria-label="Messages">
            {messages.map((message) => (
              <Message key={message.id} message={message} occupe={envoi !== null} surReponse={repondre} source={source} surSource={setSource} />
            ))}
            {enAttente && envoi.texte && <Question texte={envoi.texte} />}
            {enAttente && <Suivi etapes={etapes} />}
          </div>
          {erreur && (
            <p className="texte-erreur" role="alert">
              {erreur}
            </p>
          )}
        </div>

        <form
          className="saisie"
          onSubmit={(e) => {
            e.preventDefault();
            envoyerTexte(texte);
          }}
        >
          <div className="phrase">
            <textarea
              aria-label="Votre message"
              aria-describedby="message-aide"
              placeholder="Écrivez ici"
              ref={champ}
              rows={1}
              maxLength={LONGUEUR_MAX}
              value={texte}
              onChange={(e) => setTexte(e.target.value)}
              onKeyDown={(e) => {
                // isComposing : Entrée valide alors un caractère composé, pas le message.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  envoyerTexte(texte);
                }
              }}
            />
            <button type="submit" className="bouton" disabled={envoi !== null}>
              Demander
            </button>
          </div>
          <p id="message-aide">
            {envoi && !enAttente ? "Une réponse est en préparation dans une autre conversation." : "Entrée pour envoyer, Maj + Entrée pour aller à la ligne."}
          </p>
        </form>
      </section>

      <aside className="a-cote" aria-label={source ? "Document" : "Votre calendrier"}>
        {source ? (
          <Feuille source={source} surFermer={() => setSource(null)} />
        ) : (
          <MurAssistant
            key={preparee?.id}
            preparee={preparee?.confirmation ?? null}
            attend={preparee?.confirmation_etat === "en_attente"}
            version={messages.length}
          />
        )}
      </aside>
    </div>
  );
}

/** Le mois concerné et le solde. Une demande préparée y est posée en terre crue. */
function MurAssistant({ preparee, attend, version }: Readonly<{ preparee: Confirmation | null; attend: boolean; version: number }>) {
  const proposee = attend ? preparee : null;
  const jours = proposee ? listerJours(proposee) : [];
  // Une fois la demande envoyée, le mur reste sur le même mois : on y voit les carreaux posés.
  const [mois, setMois] = useState((preparee?.dates[0] ?? aujourdhui()).slice(0, 7));
  const calendrier = useLecture<Calendrier>(`/api/calendrier?date_debut=${mois}-01&date_fin=${finirMois(mois)}`);
  const dossier = useLecture<Dossier>("/api/dossier");
  // Une demande vient peut-être d'être créée ou abandonnée.
  const lue = useRef(version);
  useEffect(() => {
    if (lue.current === version) return;
    lue.current = version;
    calendrier.relire();
    dossier.relire();
  }, [version]);

  const disponible = dossier.donnees?.soldes.find((s) => s.type_conge === "annuel")?.disponible;
  const restant = proposee?.type === "conge" ? proposee.solde_restant : disponible;
  return (
    <>
      <ChoixMois mois={mois} surChoix={setMois} />
      <MurMois
        mois={mois}
        feries={calendrier.donnees?.feries ?? []}
        marques={marquerAbsences(calendrier.donnees?.absences ?? [])}
        choisis={new Set(jours)}
        matiereChoisie={proposee && proposee.type !== "attestation" ? `attente-${proposee.type}` : undefined}
      />
      {disponible !== undefined && restant !== undefined && (
        <div className="solde">
          <strong>
            {restant < disponible
              ? `${compter(disponible, "jour")}, ${compter(disponible - restant, "posé")}, ${compter(restant, "restant")}`
              : `Votre solde : ${compter(disponible, "jour")}`}
          </strong>
          <Rangee plein={restant} total={Math.min(disponible, 30)} matiere="conge" cote="min(8.33%, 3.5rem)" />
        </div>
      )}
    </>
  );
}

/** Étapes visibles pendant l'attente : la personne sait que l'assistant travaille, et sur quoi. */
function Suivi({ etapes }: Readonly<{ etapes: Activite[] }>) {
  const [secondes, setSecondes] = useState(0);
  useEffect(() => {
    const debut = Date.now();
    const minuteur = setInterval(() => setSecondes(Math.floor((Date.now() - debut) / 1000)), 1000);
    return () => clearInterval(minuteur);
  }, []);
  return (
    <div className="suivi">
      {etapes.length > 0 && (
        <ol className="etapes">
          {etapes.map((etape, n) => (
            <Etape key={etape.id} rang={n} outil={etape.outil} titre={nommerEtape(etape.outil, etape.detail)} succes={etape.succes} />
          ))}
        </ol>
      )}
      <p>
        <span className="rond-attente" aria-hidden="true" /> L'assistant prépare sa réponse…{" "}
        {/* Le compteur change chaque seconde : un lecteur d'écran ne doit pas le lire. */}
        <span aria-hidden="true">{secondes} s</span>
      </p>
      {secondes >= 10 && <p>Une réponse peut prendre jusqu'à deux minutes : le modèle tourne sur cet ordinateur.</p>}
    </div>
  );
}

/** Lit chaque seconde les outils appelés par l'agent. Une panne du suivi n'empêche pas de recevoir la réponse. */
function useActivite() {
  const [etapes, setEtapes] = useState<Activite[]>([]);
  const arretEnCours = useRef<() => void>(() => {});
  useEffect(() => () => arretEnCours.current(), []);

  async function suivre(): Promise<() => void> {
    setEtapes([]);
    let actif = true;
    let minuteur: ReturnType<typeof setTimeout>;
    const arreter = () => {
      actif = false;
      clearTimeout(minuteur);
    };
    arretEnCours.current = arreter;

    let dernier: number | null = null;
    try {
      const { appels } = await api.lire<{ appels: Activite[] }>("/api/assistant/activite");
      dernier = appels.at(-1)?.id ?? 0;
    } catch {
      // Sans point de départ, on ne suit rien : la réponse arrivera quand même.
    }
    async function lire() {
      try {
        const { appels } = await api.lire<{ appels: Activite[] }>(`/api/assistant/activite?apres=${dernier}`);
        if (!actif) return;
        if (appels.length) {
          dernier = appels.at(-1)!.id;
          setEtapes((avant) => [...avant, ...appels]);
        }
      } catch {
        // On réessaie à la prochaine seconde.
      }
      if (actif) minuteur = setTimeout(lire, 1000);
    }
    if (dernier !== null) minuteur = setTimeout(lire, 1000);
    return arreter;
  }

  return { etapes, suivre };
}
