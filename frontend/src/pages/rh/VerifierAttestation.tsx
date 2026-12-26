import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { useLecture } from "../../api/requetes";
import type { VerificationAttestation } from "../../api/types";
import { ChampTexte, montrerPremiereErreur } from "../../composants/Champ";
import { Resultat } from "../../composants/Etats";
import { ecrireCourt } from "../../outils/dates";

/** Page publique, ouverte par le QR code d'une attestation. Une banque peut vérifier le document sans compte. */
export function VerifierAttestation() {
  const { code } = useParams();
  const naviguer = useNavigate();
  const [saisie, setSaisie] = useState(code ?? "");
  const [verifie, setVerifie] = useState(false);
  const lecture = useLecture<VerificationAttestation>(code ? `/api/attestations/${encodeURIComponent(code)}` : null);

  return (
    <main className="page-publique">
      <title>Vérifier une attestation · TalentDesk</title>
      <h1>Vérifier une attestation</h1>
      <p>Saisissez le code imprimé sur le document. Aucun compte n'est nécessaire.</p>
      <form
        className="formulaire"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setVerifie(true);
          if (!saisie.trim()) return montrerPremiereErreur(e.currentTarget);
          if (saisie.trim() === code) lecture.relire();
          else naviguer(`/verifier/${encodeURIComponent(saisie.trim())}`);
        }}
      >
        <ChampTexte
          libelle="Code de l'attestation"
          name="code"
          autoComplete="off"
          spellCheck={false}
          value={saisie}
          onChange={(e) => setSaisie(e.target.value)}
          erreur={verifie && !saisie.trim() ? "Saisissez le code de l'attestation." : null}
        />
        <button type="submit" className="bouton">
          Vérifier
        </button>
      </form>
      <div aria-live="polite">
        {code && (
          <Resultat lecture={lecture}>
            {(attestation) => (
              <div className="carte" data-valide={attestation.valide}>
                <h2>{attestation.valide ? "Attestation authentique" : "Attestation non valide"}</h2>
                <dl className="fiche">
                  <dt>Délivrée à</dt>
                  <dd>{attestation.nom}</dd>
                  <dt>Document</dt>
                  <dd>{attestation.type === "salaire" ? "Attestation de salaire" : "Attestation de travail"}</dd>
                  <dt>Date</dt>
                  <dd>{ecrireCourt(attestation.emise_le)}</dd>
                </dl>
              </div>
            )}
          </Resultat>
        )}
      </div>
      <Link to="/">Ouvrir TalentDesk</Link>
    </main>
  );
}
