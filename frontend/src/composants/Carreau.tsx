import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode } from "react";

import type { Statut, TypeDemande } from "../api/types";

/** Aspect d'un carreau. Chaque nom correspond à une ligne des images, voir style/carreaux.css. */
export type Matiere =
  | "ouvre"
  | "repos"
  | "conge"
  | "teletravail"
  | "formation"
  | "attente-conge"
  | "attente-teletravail"
  | "attente-formation"
  | "ferie"
  | "refus";

/** En attente : terre crue. Validé : émaillé. Une attestation prête porte l'étoile du sceau. */
export function choisirMatiere(type: TypeDemande, statut: Statut): Matiere {
  if (statut === "refusee") return "refus";
  if (statut === "annulee") return "repos";
  const couleur = type === "attestation" ? "conge" : type;
  if (statut === "en_attente") return `attente-${couleur}`;
  return type === "attestation" ? "ferie" : couleur;
}

/** Style d'un carreau. `rang` change la variante : deux voisins ne se ressemblent pas. */
export const peindre = (matiere: Matiere, rang = 0): CSSProperties =>
  ({ "--matiere": `var(--m-${matiere})`, "--variante": `${((rang * 7 + 3) % 5) * 25}%` }) as CSSProperties;

type Commun = { matiere: Matiere; rang?: number; petit?: boolean; mouvement?: "pose" | "cuisson"; delai?: number; children?: ReactNode };

const attributs = ({ matiere, rang, petit, mouvement, delai, className }: Commun & { className?: string }) => ({
  className: className ? `carreau ${className}` : "carreau",
  "data-petit": petit ? true : undefined,
  "data-mouvement": mouvement,
  style: { ...peindre(matiere, rang), ...(delai && { animationDelay: `${delai}ms` }) },
});

/** Un carreau décoratif : le texte à côté dit toujours la même chose. */
export function Carreau({ matiere, rang, petit, mouvement, delai, className, children, ...reste }: Commun & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span aria-hidden="true" {...reste} {...attributs({ matiere, rang, petit, mouvement, delai, className })}>
      {children}
    </span>
  );
}

/** Un carreau à toucher. */
export function CarreauBouton({ matiere, rang, petit, mouvement, delai, className, children, ...reste }: Commun & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...reste} {...attributs({ matiere, rang, petit, mouvement, delai, className })}>
      {children}
    </button>
  );
}

/** Une bande de petits carreaux : `plein` carreaux de couleur, puis le reste jusqu'à `total`. */
export function Rangee({ plein, total = plein, matiere, reste, cote }: Readonly<{ plein: number; total?: number; matiere: Matiere; reste?: Matiere; cote?: string }>) {
  return (
    <span className="rangee" aria-hidden="true" style={cote ? ({ "--cote": cote } as CSSProperties) : undefined}>
      {Array.from({ length: Math.ceil(total) }, (_, n) => (
        <Carreau key={n} petit rang={n} matiere={n < plein ? matiere : (reste ?? matiere)} data-pale={(n >= plein && !reste) || undefined} />
      ))}
    </span>
  );
}

/** Bande décorative en haut d'un document. */
export function Frise({ matieres }: Readonly<{ matieres: Matiere[] }>) {
  return (
    <span className="frise" aria-hidden="true">
      {Array.from({ length: 48 }, (_, n) => (
        <Carreau key={n} rang={n} matiere={n % 2 ? "ouvre" : matieres[(n / 2) % matieres.length]} />
      ))}
    </span>
  );
}
