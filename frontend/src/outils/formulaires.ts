/** Lit un champ texte d'un formulaire. Un fichier ou un champ absent donne un texte vide. */
export function lireChamp(formulaire: FormData, champ: string): string {
  const valeur = formulaire.get(champ);
  return typeof valeur === "string" ? valeur : "";
}
