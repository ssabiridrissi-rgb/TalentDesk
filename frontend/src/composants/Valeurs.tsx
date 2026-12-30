import type { ReactNode } from "react";

import { avecCles } from "../outils/listes";

/** Affiche les paramètres ou le résultat d'un outil, sans montrer d'accolades. */
export function Valeurs({ valeur }: Readonly<{ valeur: unknown }>): ReactNode {
  if (valeur === null || valeur === undefined || valeur === "") return "–";
  if (typeof valeur === "boolean") return valeur ? "oui" : "non";
  if (typeof valeur === "string" || typeof valeur === "number") return valeur;
  if (typeof valeur !== "object") return "–";
  if (Array.isArray(valeur)) {
    if (!valeur.length) return "aucun élément";
    if (valeur.every((element) => typeof element !== "object")) return valeur.join(", ");
    return (
      <ol className="valeurs-liste">
        {avecCles(valeur, (element) => JSON.stringify(element)).map(({ cle, element }) => (
          <li key={cle}>
            <Valeurs valeur={element} />
          </li>
        ))}
      </ol>
    );
  }
  const champs = Object.entries(valeur);
  if (!champs.length) return "aucun";
  return (
    <dl className="valeurs">
      {champs.map(([nom, contenu]) => (
        <div key={nom}>
          <dt>{nom.replaceAll("_", " ")}</dt>
          <dd>
            <Valeurs valeur={contenu} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Résultat d'un outil au format du contrat : ses données, ou le message d'erreur. */
export function ResultatOutil({ resultat }: Readonly<{ resultat: Record<string, unknown> }>) {
  const erreur = resultat.erreur as { code?: string; message?: string } | undefined;
  if (erreur?.message) {
    return (
      <p className="texte-erreur">
        {erreur.message} ({erreur.code})
      </p>
    );
  }
  return <Valeurs valeur={resultat.donnees ?? resultat} />;
}
