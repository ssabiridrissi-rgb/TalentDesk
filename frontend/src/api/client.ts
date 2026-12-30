const URL_API = import.meta.env.VITE_API_URL ?? "http://localhost:8000";
const CLE_JETON = "talentdesk.jeton";

/** Erreur renvoyée par le backend au format du contrat : code et message. */
export class ErreurApi extends Error {
  code: string;
  statut: number;

  constructor(code: string, message: string, statut: number) {
    super(message);
    this.code = code;
    this.statut = statut;
  }
}

/** Lit le jeton de connexion. Il disparaît quand l'onglet est fermé. */
export function lireJeton(): string | null {
  return sessionStorage.getItem(CLE_JETON);
}

/** Garde le jeton, ou l'efface si la valeur est null. */
export function garderJeton(jeton: string | null): void {
  if (jeton) sessionStorage.setItem(CLE_JETON, jeton);
  else sessionStorage.removeItem(CLE_JETON);
}

/** Transforme une réponse en erreur, même si le backend n'a pas renvoyé de JSON. */
async function lireErreur(reponse: Response): Promise<ErreurApi> {
  const contenu = await reponse.json().catch(() => null);
  const code = contenu?.erreur?.code ?? "ERREUR_SERVEUR";
  const message = contenu?.erreur?.message ?? "Le serveur n'a pas pu répondre. Réessayez dans un instant.";
  return new ErreurApi(code, message, reponse.status);
}

/** Envoie une requête au backend avec le jeton de connexion. */
async function envoyer<T>(methode: string, chemin: string, corps?: unknown): Promise<T> {
  const entetes: Record<string, string> = {};
  const jeton = lireJeton();
  if (jeton) entetes.Authorization = `Bearer ${jeton}`;

  // Pour un fichier (FormData), le navigateur choisit lui-même le Content-Type.
  const estFichier = corps instanceof FormData;
  let contenu: BodyInit | undefined;
  if (estFichier) contenu = corps;
  else if (corps !== undefined) {
    entetes["Content-Type"] = "application/json";
    contenu = JSON.stringify(corps);
  }

  let reponse: Response;
  try {
    reponse = await fetch(URL_API + chemin, {
      method: methode,
      headers: entetes,
      body: contenu,
    });
  } catch {
    throw new ErreurApi("RESEAU", "Le serveur est injoignable. Vérifiez que le backend est lancé.", 0);
  }

  if (!reponse.ok) throw await lireErreur(reponse);
  if (reponse.status === 204) return undefined as T;
  return (await reponse.json()) as T;
}

export const api = {
  lire: <T>(chemin: string) => envoyer<T>("GET", chemin),
  poster: <T>(chemin: string, corps?: unknown) => envoyer<T>("POST", chemin, corps),
};
