import type { ReactNode } from "react";

export type Colonne<L> = { titre: string; valeur: (ligne: L) => ReactNode; nombre?: boolean };

/**
 * Tableau de gestion. Sur téléphone, chaque ligne devient une carte :
 * data-titre donne alors le nom de la colonne devant sa valeur.
 */
export function Tableau<L>({
  legende,
  colonnes,
  lignes,
  cle,
}: Readonly<{
  legende: string;
  colonnes: Colonne<L>[];
  lignes: L[];
  cle: (ligne: L) => string | number;
}>) {
  return (
    <table className="tableau">
      <caption className="masque">{legende}</caption>
      <thead>
        <tr>
          {colonnes.map((colonne) => (
            <th key={colonne.titre} scope="col" data-nombre={colonne.nombre || undefined}>
              {colonne.titre}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lignes.map((ligne) => (
          <tr key={cle(ligne)}>
            {colonnes.map((colonne) => (
              <td key={colonne.titre} data-titre={colonne.titre} data-nombre={colonne.nombre || undefined}>
                {colonne.valeur(ligne)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
