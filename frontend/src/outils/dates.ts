/**
 * Dates au format AAAA-MM-JJ.
 * On construit toujours la date en heure locale : new Date("2027-04-05") serait en heure de Londres
 * et pourrait afficher la veille.
 */

export function versDate(texte: string): Date {
  const [annee, mois, jour] = texte.slice(0, 10).split("-").map(Number);
  return new Date(annee, mois - 1, jour);
}

export function versTexte(date: Date): string {
  const deuxChiffres = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${deuxChiffres(date.getMonth() + 1)}-${deuxChiffres(date.getDate())}`;
}

export function aujourdhui(): string {
  return versTexte(new Date());
}

export function ajouterJours(texte: string, nombre: number): string {
  const date = versDate(texte);
  date.setDate(date.getDate() + nombre);
  return versTexte(date);
}

/** Tous les jours entre deux dates comprises. */
export function listerPeriode(debut: string, fin: string): string[] {
  const jours = [];
  for (let jour = debut; jour <= fin; jour = ajouterJours(jour, 1)) jours.push(jour);
  return jours;
}

export function estWeekend(texte: string): boolean {
  return [0, 6].includes(versDate(texte).getDay());
}

// --- Mois au format AAAA-MM ---

export function decalerMois(mois: string, decalage: number): string {
  const date = versDate(`${mois}-01`);
  date.setMonth(date.getMonth() + decalage);
  return versTexte(date).slice(0, 7);
}

/** Dernier jour du mois. */
export const finirMois = (mois: string) => ajouterJours(`${decalerMois(mois, 1)}-01`, -1);

export function joursDuMois(mois: string): string[] {
  return listerPeriode(`${mois}-01`, finirMois(mois));
}

/** Lundi de la même semaine. */
export function trouverLundi(texte: string): string {
  return ajouterJours(texte, -((versDate(texte).getDay() + 6) % 7));
}

// --- Écriture en français ---

const FORMAT_COURT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const FORMAT_MOIS = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const FORMAT_HEURE = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const NOM_MOIS = new Intl.DateTimeFormat("fr-FR", { month: "long" });
const NOM_JOUR = new Intl.DateTimeFormat("fr-FR", { weekday: "long" });

export const ecrireCourt = (texte: string) => FORMAT_COURT.format(versDate(texte));
export const ecrireMois = (mois: string) => FORMAT_MOIS.format(versDate(`${mois}-01`));
export const nommerMois = (texte: string) => NOM_MOIS.format(versDate(texte));
export const ecrireMoment = (moment: string) =>
  `${FORMAT_COURT.format(new Date(moment))} à ${FORMAT_HEURE.format(new Date(moment))}`;

/** « 5 », « 1er » ou « lundi 5 ». */
function numeroter(texte: string, semaine: boolean): string {
  const date = versDate(texte);
  const numero = date.getDate() === 1 ? "1er" : String(date.getDate());
  return semaine ? `${NOM_JOUR.format(date)} ${numero}` : numero;
}

/** L'année n'est écrite que si ce n'est pas celle d'aujourd'hui. */
export const ecrireAnneeSiAutre = (texte: string) => (texte.slice(0, 4) === aujourdhui().slice(0, 4) ? "" : ` ${texte.slice(0, 4)}`);

/** « 5 avril », ou « lundi 5 avril » avec le jour de la semaine. */
export const ecrireJour = (texte: string, semaine = false) => `${numeroter(texte, semaine)} ${nommerMois(texte)}${ecrireAnneeSiAutre(texte)}`;

/** « du 5 au 9 avril », « le 5 avril » ou « du 29 mars au 2 avril ». */
export function ecrirePeriode(debut: string, fin: string, semaine = false): string {
  if (debut === fin) return `le ${ecrireJour(debut, semaine)}`;
  const memeMois = debut.slice(0, 7) === fin.slice(0, 7);
  const memeAnnee = debut.slice(0, 4) === fin.slice(0, 4);
  let depart = numeroter(debut, semaine);
  if (!memeMois) depart += ` ${nommerMois(debut)}`;
  if (!memeAnnee) depart += ` ${debut.slice(0, 4)}`;
  return `du ${depart} au ${ecrireJour(fin, semaine)}`;
}

/** « les 5 et 7 avril », ou chaque jour en entier s'ils sont dans des mois différents. */
export function ecrireListe(jours: string[]): string {
  if (jours.length === 1) return `le ${ecrireJour(jours[0])}`;
  const memeMois = jours.every((jour) => jour.slice(0, 7) === jours[0].slice(0, 7));
  const textes = jours.map((jour) => (memeMois ? numeroter(jour, false) : ecrireJour(jour)));
  const dernier = memeMois ? ecrireJour(jours.at(-1)!) : textes.at(-1);
  return `les ${textes.slice(0, -1).join(", ")} et ${dernier}`;
}
