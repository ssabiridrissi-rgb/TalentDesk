import { useState } from "react";
import { Link } from "react-router";

import { useAction } from "../../api/requetes";
import { useSession } from "../../api/session";
import { ChampTexte, montrerPremiereErreur } from "../../composants/Champ";

/** Page de connexion. */
export function Connexion() {
  const { connecter, expiree } = useSession();
  const { enCours, erreur, lancer } = useAction();
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [visible, setVisible] = useState(false);
  const [verifie, setVerifie] = useState(false);

  return (
    <main className="page-publique">
      <title>Connexion · TalentDesk</title>
      <h1>TalentDesk</h1>
      <p>Vos congés, formations et attestations, avec un assistant qui connaît les règles.</p>
      <form
        className="formulaire"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setVerifie(true);
          if (!email.trim() || !motDePasse) return montrerPremiereErreur(e.currentTarget);
          if (!enCours) void lancer(() => connecter(email.trim(), motDePasse));
        }}
      >
        {expiree && <p role="status">Votre session a expiré. Reconnectez-vous pour continuer.</p>}
        <ChampTexte
          libelle="Adresse e-mail"
          name="email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          erreur={verifie && !email.trim() ? "Saisissez votre adresse e-mail." : null}
        />
        <ChampTexte
          libelle="Mot de passe"
          name="mot_de_passe"
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
          erreur={verifie && !motDePasse ? "Saisissez votre mot de passe." : null}
        />
        <label className="case">
          <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Afficher le mot de passe
        </label>
        {erreur && (
          <p className="texte-erreur" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="bouton" disabled={enCours}>
          {enCours ? "Connexion…" : "Se connecter"}
        </button>
      </form>
      <Link to="/verifier">Vérifier une attestation</Link>
    </main>
  );
}
