import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";

import { api } from "../../api/client";
import { lireMessage, useLecture } from "../../api/requetes";
import type { Activite, Confirmation, Conversation, ReponseAssistant, ResumeConversation } from "../../api/types";
import { Chargement, MessageErreur, Resultat } from "../../composants/Etats";
import { Page } from "../../composants/Page";
import { ecrireMoment } from "../../outils/dates";
import { nommerEtape } from "../../outils/libelles";
import { Message, Texte } from "./Message";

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
  const { etapes, suivre } = useActivite();
  const fin = useRef<HTMLDivElement>(null);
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

  const actuelle = conversation?.id === ouverte ? conversation : null;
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
  const enAttente = envoi !== null && envoi.conversation === ouverte;
  useEffect(() => {
    if (messages.length || enAttente) fin.current?.scrollIntoView({ block: "end" });
  }, [messages.length, enAttente, etapes.length]);

  /** Envoie une phrase ou une confirmation, puis relit la conversation complète. */
  async function envoyer(route: string, corps: object, phrase: string | null): Promise<void> {
    if (envoi) return;
    const depart = ouverte;
    setEnvoi({ conversation: depart, texte: phrase });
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
    setParametres(id ? { conversation: id } : {});
    if (!id) champ.current?.focus();
  }

  return (
    <Page titre="Assistant RH" intro="Posez une question ou décrivez votre demande. Rien n'est créé sans votre accord.">
      <div className="assistant">
        <aside className="conversations" aria-label="Conversations">
          <button type="button" className="bouton bouton-secondaire" onClick={() => ouvrir(null)}>
            Nouvelle conversation
          </button>
          <Resultat lecture={liste}>
            {({ conversations }) =>
              conversations.length ? (
                <ul>
                  {conversations.map(({ id, titre, modifiee_le }) => (
                    <li key={id}>
                      <button type="button" aria-current={id === ouverte || undefined} onClick={() => ouvrir(id)}>
                        <span>{titre}</span>
                        <span className="aide">{ecrireMoment(modifiee_le)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="aide">Vos conversations seront gardées ici.</p>
              )
            }
          </Resultat>
        </aside>

        <section className="discussion" aria-label="Discussion">
          <div className="messages">
            {erreurLecture && <MessageErreur message={erreurLecture} surReessayer={() => setEssai((n) => n + 1)} />}
            {ouverte && !actuelle && !erreurLecture && <Chargement texte="Ouverture de la conversation" />}
            {!ouverte && !enAttente && (
              <div className="exemples">
                <h2>Par exemple</h2>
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
            <div role="log" aria-label="Messages">
              {messages.map((message) => (
                <Message key={message.id} message={message} occupe={envoi !== null} surReponse={repondre} />
              ))}
              {enAttente && envoi.texte && (
                <article className="message" data-auteur="employe">
                  <h2 className="masque">Vous</h2>
                  <Texte texte={envoi.texte} />
                </article>
              )}
              {enAttente && <Suivi etapes={etapes} />}
            </div>
            {erreur && (
              <p className="texte-erreur" role="alert">
                {erreur}
              </p>
            )}
            <div ref={fin} className="fin-messages" />
          </div>

          <form
            className="saisie"
            onSubmit={(e) => {
              e.preventDefault();
              envoyerTexte(texte);
            }}
          >
            <label htmlFor="message">Votre message</label>
            <textarea
              id="message"
              ref={champ}
              rows={2}
              maxLength={LONGUEUR_MAX}
              value={texte}
              aria-describedby="message-aide"
              onChange={(e) => setTexte(e.target.value)}
              onKeyDown={(e) => {
                // isComposing : Entrée valide alors un caractère composé, pas le message.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  envoyerTexte(texte);
                }
              }}
            />
            <div className="actions">
              <span className="aide" id="message-aide">
                {envoi && !enAttente ? "Une réponse est en préparation dans une autre conversation." : "Entrée pour envoyer, Maj + Entrée pour aller à la ligne."}
              </span>
              <button type="submit" className="bouton" disabled={envoi !== null}>
                Envoyer
              </button>
            </div>
          </form>
        </section>
      </div>
    </Page>
  );
}

/** Étapes visibles pendant l'attente : la personne sait que l'assistant travaille, et sur quoi. */
function Suivi({ etapes }: { etapes: Activite[] }) {
  const [secondes, setSecondes] = useState(0);
  useEffect(() => {
    const debut = Date.now();
    const minuteur = setInterval(() => setSecondes(Math.floor((Date.now() - debut) / 1000)), 1000);
    return () => clearInterval(minuteur);
  }, []);
  return (
    <div className="message suivi" data-auteur="assistant">
      {etapes.length > 0 && (
        <ol>
          {etapes.map((etape) => (
            <li key={etape.id} data-succes={etape.succes}>
              {nommerEtape(etape.outil, etape.detail)}
              {!etape.succes && " : échec"}
            </li>
          ))}
        </ol>
      )}
      <p>
        <span className="rond-attente" aria-hidden="true" /> L'assistant prépare sa réponse…{" "}
        {/* Le compteur change chaque seconde : un lecteur d'écran ne doit pas le lire. */}
        <span aria-hidden="true">{secondes} s</span>
      </p>
      {secondes >= 10 && <p className="aide">Une réponse peut prendre jusqu'à deux minutes : le modèle tourne sur cet ordinateur.</p>}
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

    let dernier: number;
    try {
      const { appels } = await api.lire<{ appels: Activite[] }>("/api/assistant/activite");
      dernier = appels[appels.length - 1]?.id ?? 0;
    } catch {
      return arreter;
    }
    async function lire() {
      try {
        const { appels } = await api.lire<{ appels: Activite[] }>(`/api/assistant/activite?apres=${dernier}`);
        if (!actif) return;
        if (appels.length) {
          dernier = appels[appels.length - 1].id;
          setEtapes((avant) => [...avant, ...appels]);
        }
      } catch {
        // On réessaie à la prochaine seconde.
      }
      if (actif) minuteur = setTimeout(lire, 1000);
    }
    minuteur = setTimeout(lire, 1000);
    return arreter;
  }

  return { etapes, suivre };
}
