import type { Contrat, SousType } from "../api/types";
import { ecrireJour } from "../outils/dates";
import { Carreau, Frise } from "./Carreau";
import { Marque } from "./Marque";
import sceau from "../style/images/sceau.webp";

type Props = {
  type: SousType | null;
  nom: string;
  contrat: Contrat;
  /** Absent tant que le sceau n'est pas posé. */
  signature?: { code: string; date: string; par: string } | null;
};

/** Aperçu d'une attestation, avec le même texte que le PDF du backend (backend/attestation.py). */
export function Attestation({ type, nom, contrat, signature }: Readonly<Props>) {
  const nature = contrat.type_contrat === "CDI" ? "à durée indéterminée (CDI)" : "à durée déterminée (CDD)";
  return (
    <article className="papier" aria-label={`Aperçu de l'attestation de ${nom}`}>
      <Frise matieres={["conge", "teletravail", "formation"]} />
      <div className="papier-texte">
        <header>
          <Marque />
          <span className="aide">{signature ? `Code ${signature.code}` : "Code créé à la validation"}</span>
        </header>
        <h3>{type === "salaire" ? "Attestation de salaire" : "Attestation de travail"}</h3>
        <p>
          Le service des ressources humaines de TalentDesk atteste que <strong>{nom}</strong> travaille dans notre entreprise depuis le{" "}
          <strong>{ecrireJour(contrat.date_embauche)}</strong>, avec un contrat {nature}
          {contrat.date_fin && `, jusqu'au ${ecrireJour(contrat.date_fin)}`}.
        </p>
        <p>
          Poste occupé : <strong>{contrat.poste}</strong>, service {contrat.service}.
        </p>
        {type === "salaire" && (
          <p>
            Salaire mensuel : <strong>{contrat.salaire.toLocaleString("fr-FR")} dirhams</strong>.
          </p>
        )}
        <p>Cette attestation est délivrée à sa demande, pour servir et valoir ce que de droit.</p>
        <footer>
          <p>
            {signature ? (
              <>
                Émise le {ecrireJour(signature.date)}
                <br />
                <strong>{signature.par}</strong>
              </>
            ) : (
              "En attente du sceau du service RH"
            )}
            <span className="fictif">Document fictif</span>
          </p>
          {signature ? <img src={sceau} alt="Sceau posé" className="sceau" width="130" height="130" /> : <Carreau matiere="attente-conge" rang={2} className="sceau" />}
        </footer>
      </div>
    </article>
  );
}
