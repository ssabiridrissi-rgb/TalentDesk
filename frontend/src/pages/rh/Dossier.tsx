import { useLecture } from "../../api/requetes";
import type { Contrat, Dossier as Donnees, Solde } from "../../api/types";
import { Resultat } from "../../composants/Etats";
import { Page, Section } from "../../composants/Page";
import { ecrireCourt } from "../../outils/dates";
import { compter, ecrireAnciennete, ecrireSalaire, SOUS_TYPES } from "../../outils/libelles";

/** Dossier de la personne connectée. */
export function Dossier() {
  const lecture = useLecture<Donnees>("/api/dossier");
  return (
    <Page titre="Mon dossier" intro="Ces informations sont visibles par vous et par le service RH.">
      <Resultat lecture={lecture}>
        {({ utilisateur, contrat, soldes }) => (
          <>
            <Section titre="Mes congés">
              <Soldes soldes={soldes} />
            </Section>
            <Section titre="Mon contrat">
              <FicheContrat nom={utilisateur.nom} email={utilisateur.email} contrat={contrat} />
            </Section>
          </>
        )}
      </Resultat>
    </Page>
  );
}

/** Solde, jours déjà demandés et jours encore disponibles. */
export function Soldes({ soldes }: Readonly<{ soldes: Solde[] }>) {
  return (
    <ul className="chiffres">
      {soldes.map((solde) => (
        <li className="carte" key={solde.type_conge}>
          <span>{SOUS_TYPES[solde.type_conge as keyof typeof SOUS_TYPES] ?? solde.type_conge}</span>
          <strong className="chiffre">{compter(solde.disponible, "jour disponible", "jours disponibles")}</strong>
          <span className="aide">
            Solde : {compter(solde.solde, "jour")}
            {solde.en_attente > 0 && `, dont ${solde.en_attente} en attente de validation`}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function FicheContrat({ nom, email, contrat }: Readonly<{ nom: string; email: string; contrat: Contrat }>) {
  const lignes: [string, string | null][] = [
    ["Nom", nom],
    ["Adresse e-mail", email],
    ["Poste", contrat.poste],
    ["Service", contrat.service],
    ["Manager", contrat.manager],
    ["Contrat", contrat.type_contrat],
    ["Date d'embauche", ecrireCourt(contrat.date_embauche)],
    ["Fin du contrat", contrat.date_fin && ecrireCourt(contrat.date_fin)],
    ["Ancienneté", ecrireAnciennete(contrat.anciennete_mois)],
    ["Salaire", ecrireSalaire(contrat.salaire)],
  ];
  return (
    <dl className="fiche carte">
      {lignes
        .filter(([, valeur]) => valeur)
        .map(([titre, valeur]) => (
          <div key={titre}>
            <dt>{titre}</dt>
            <dd>{valeur}</dd>
          </div>
        ))}
    </dl>
  );
}
