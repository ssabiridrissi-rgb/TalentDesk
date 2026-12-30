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

export function joursDuMois(mois: string): string[] {
  return listerPeriode(`${mois}-01`, ajouterJours(`${decalerMois(mois, 1)}-01`, -1));
}

// --- Écriture en français ---

const FORMAT_LONG = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const FORMAT_COURT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const FORMAT_MOIS = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const FORMAT_HEURE = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

export const ecrireLong = (texte: string) => FORMAT_LONG.format(versDate(texte));
export const ecrireCourt = (texte: string) => FORMAT_COURT.format(versDate(texte));
export const ecrireMois = (mois: string) => FORMAT_MOIS.format(versDate(`${mois}-01`));
export const ecrireMoment = (moment: string) =>
  `${FORMAT_COURT.format(new Date(moment))} à ${FORMAT_HEURE.format(new Date(moment))}`;

export function ecrirePeriode(debut: string, fin: string): string {
  return debut === fin ? `le ${ecrireCourt(debut)}` : `du ${ecrireCourt(debut)} au ${ecrireCourt(fin)}`;
}
