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

// La session s'inscrit ici pour être prévenue quand le backend refuse le jeton.
let surJetonRefuse = () => {};
export function ecouterJetonRefuse(action: () => void): void {
  surJetonRefuse = action;
}

/** Transforme une réponse en erreur, même si le backend n'a pas renvoyé de JSON. */
async function lireErreur(reponse: Response): Promise<ErreurApi> {
  const contenu = await reponse.json().catch(() => null);
  const code = contenu?.erreur?.code ?? "ERREUR_SERVEUR";
  const message = contenu?.erreur?.message ?? "Le serveur n'a pas pu répondre. Réessayez dans un instant.";
  return new ErreurApi(code, message, reponse.status);
}

/** Envoie la requête au backend, ou aux fausses réponses avec VITE_MODE_SIMULATION=true. */
async function transporter(chemin: string, options: RequestInit): Promise<Response> {
  if (import.meta.env.VITE_MODE_SIMULATION === "true") {
    const { repondre } = await import("../simulation/serveur");
    return repondre(chemin, options);
  }
  return fetch(URL_API + chemin, options);
}

/** Envoie une requête avec le jeton de connexion. */
async function envoyer(methode: string, chemin: string, corps?: unknown, signal?: AbortSignal): Promise<Response> {
  const entetes: Record<string, string> = {};
  const jeton = lireJeton();
  if (jeton) entetes.Authorization = `Bearer ${jeton}`;

  // Pour un fichier (FormData), le navigateur choisit lui-même le Content-Type.
  const estFichier = corps instanceof FormData;
  if (corps !== undefined && !estFichier) entetes["Content-Type"] = "application/json";

  let contenu: BodyInit | undefined;
  if (estFichier) contenu = corps;
  else if (corps !== undefined) contenu = JSON.stringify(corps);

  let reponse: Response;
  try {
    reponse = await transporter(chemin, {
      method: methode,
      headers: entetes,
      body: contenu,
      signal,
    });
  } catch (erreur) {
    if (signal?.aborted) throw erreur;
    throw new ErreurApi("RESEAU", "Le serveur est injoignable. Vérifiez que le backend est lancé.", 0);
  }

  if (!reponse.ok) {
    // Un mauvais mot de passe renvoie aussi 401, mais aucun jeton n'a alors été envoyé.
    // Le jeton a pu changer pendant l'attente : une vieille réponse ne ferme pas la nouvelle session.
    if (reponse.status === 401 && jeton && jeton === lireJeton()) surJetonRefuse();
    throw await lireErreur(reponse);
  }
  return reponse;
}

async function envoyerJson<T>(methode: string, chemin: string, corps?: unknown, signal?: AbortSignal): Promise<T> {
  const reponse = await envoyer(methode, chemin, corps, signal);
  if (reponse.status === 204) return undefined as T;
  return (await reponse.json()) as T;
}

export const api = {
  lire: <T>(chemin: string, signal?: AbortSignal) => envoyerJson<T>("GET", chemin, undefined, signal),
  poster: <T>(chemin: string, corps?: unknown, signal?: AbortSignal) => envoyerJson<T>("POST", chemin, corps, signal),
  modifier: <T>(chemin: string, corps: unknown) => envoyerJson<T>("PUT", chemin, corps),
};

/** Ajoute des filtres à une adresse, sans ceux qui sont vides. */
export function avecFiltres(chemin: string, filtres: Record<string, string | number | undefined>): string {
  const parametres = new URLSearchParams();
  for (const [nom, valeur] of Object.entries(filtres)) {
    if (valeur !== undefined && valeur !== "") parametres.set(nom, String(valeur));
  }
  const texte = parametres.toString();
  return texte ? `${chemin}?${texte}` : chemin;
}

/** Télécharge un fichier. Un simple lien ne suffit pas : il n'enverrait pas le jeton. */
export async function telecharger(chemin: string, nomFichier: string): Promise<void> {
  const reponse = await envoyer("GET", chemin);
  const adresse = URL.createObjectURL(await reponse.blob());
  const lien = document.createElement("a");
  lien.href = adresse;
  lien.download = nomFichier;
  lien.click();
  // Le navigateur a besoin d'un instant pour commencer le téléchargement.
  setTimeout(() => URL.revokeObjectURL(adresse), 10_000);
}
