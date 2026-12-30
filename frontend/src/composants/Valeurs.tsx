import { avecCles } from "../outils/listes";

/** Texte d'une valeur simple, ou null pour une liste ou un objet. */
function ecrireSimple(valeur: unknown): string | null {
  if (valeur === null || valeur === undefined || valeur === "") return "–";
  if (typeof valeur === "boolean") return valeur ? "oui" : "non";
  if (typeof valeur === "string" || typeof valeur === "number") return String(valeur);
  if (Array.isArray(valeur)) {
    if (!valeur.length) return "aucun élément";
    return valeur.every((element) => typeof element !== "object") ? valeur.join(", ") : null;
  }
  return Object.keys(valeur).length ? null : "aucun";
}

/** Affiche les paramètres ou le résultat d'un outil, sans montrer d'accolades. */
export function Valeurs({ valeur }: Readonly<{ valeur: unknown }>) {
  const texte = ecrireSimple(valeur);
  if (texte !== null) return <span>{texte}</span>;
  if (Array.isArray(valeur)) {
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
  const champs = Object.entries(valeur as Record<string, unknown>);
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
