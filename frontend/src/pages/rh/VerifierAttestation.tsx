import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { type Lecture, useLecture } from "../../api/requetes";
import type { VerificationAttestation } from "../../api/types";
import { ChampTexte, montrerPremiereErreur } from "../../composants/Champ";
import { Chargement, MessageErreur } from "../../composants/Etats";
import { Marque } from "../../composants/Marque";
import { ecrireJour } from "../../outils/dates";
import { SOUS_TYPES } from "../../outils/libelles";
import casse from "../../style/images/casse.webp";
import sceau from "../../style/images/sceau.webp";

/** Page publique, ouverte par le QR code d'une attestation. Une banque peut vérifier le document sans compte. */
export function VerifierAttestation() {
  const { code } = useParams();
  const naviguer = useNavigate();
  const [saisie, setSaisie] = useState(code ?? "");
  const [verifie, setVerifie] = useState(false);
  const lecture = useLecture<VerificationAttestation>(code ? `/api/attestations/${encodeURIComponent(code)}` : null);

  return (
    <main className="page-publique page-verification">
      <title>Vérifier une attestation · TalentDesk</title>
      <div className="page-publique-texte">
        <Marque />
        <h1>Ce document est-il vrai ?</h1>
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
            libelle="Code imprimé sur l'attestation"
            name="code"
            autoComplete="off"
            spellCheck={false}
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            erreur={verifie && !saisie.trim() ? "Saisissez le code de l'attestation." : null}
          />
          <button type="submit" className="bouton">
            Vérifier le code
          </button>
        </form>
        <p className="aide">
          Le salaire n'est jamais affiché ici. Aucun compte n'est nécessaire. <Link to="/">Ouvrir TalentDesk</Link>
        </p>
      </div>
      <div className="verdict" aria-live="polite">
        {code ? <Verdict lecture={lecture} /> : <p>Le sceau apparaîtra ici.</p>}
      </div>
    </main>
  );
}

/** Le sceau est entier si le document est vrai, brisé sinon. */
function Verdict({ lecture }: Readonly<{ lecture: Lecture<VerificationAttestation> }>) {
  const { donnees, erreur, codeErreur, relire } = lecture;
  if (codeErreur === "INTROUVABLE") {
    return (
      <>
        <img src={casse} alt="Sceau brisé" width="300" height="300" />
        <h2>Code inconnu.</h2>
        <p>{erreur} Vérifiez la saisie ; si le code est bien celui du document, ce n'est pas une attestation de TalentDesk.</p>
      </>
    );
  }
  // Une panne ne dit rien sur le document : pas de sceau brisé dans ce cas.
  if (erreur) return <MessageErreur message={erreur} surReessayer={relire} />;
  if (!donnees) return <Chargement texte="Vérification du code" />;
  const document = SOUS_TYPES[donnees.type as "travail" | "salaire"] ?? "Attestation";
  return (
    <>
      <img src={donnees.valide ? sceau : casse} alt={donnees.valide ? "Sceau entier" : "Sceau brisé"} width="300" height="300" />
      <h2>{donnees.valide ? "C'est un vrai." : "Ce document n'est plus valable."}</h2>
      <p>
        {document} de {donnees.nom}, délivrée le {ecrireJour(donnees.emise_le)} par le service RH.
      </p>
    </>
  );
}
