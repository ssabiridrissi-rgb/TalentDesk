import { useState } from "react";

import { api } from "../../api/client";
import { useAction, useLecture } from "../../api/requetes";
import { useUtilisateur } from "../../api/session";
import type { Compte, Role, SaisieCompte, TypeContrat } from "../../api/types";
import { useAnnonce } from "../../composants/Annonces";
import { ChampListe, ChampTexte } from "../../composants/Champ";
import { Confirmation, Dialogue } from "../../composants/Dialogue";
import { Resultat } from "../../composants/Etats";
import { Page } from "../../composants/Page";
import { Tableau } from "../../composants/Tableau";
import { aujourdhui } from "../../outils/dates";
import { ROLES } from "../../outils/libelles";
import { CONTRATS, useServices } from "./GestionDossiers";

const MOT_DE_PASSE_MIN = 8;

type Fenetre = { action: "creer" } | { action: "modifier" | "activer"; compte: Compte };

/** Comptes de connexion : création, rôle, mot de passe et désactivation. */
export function GestionComptes() {
  const moi = useUtilisateur();
  const lecture = useLecture<{ utilisateurs: Compte[] }>("/api/utilisateurs");
  const [fenetre, setFenetre] = useState<Fenetre | null>(null);
  const annoncer = useAnnonce();
  const fermer = () => setFenetre(null);
  const terminer = () => {
    fermer();
    lecture.relire();
  };
  return (
    <Page
      titre="Comptes"
      actions={
        <button type="button" className="bouton" onClick={() => setFenetre({ action: "creer" })}>
          Créer un compte
        </button>
      }
    >
      <Resultat lecture={lecture}>
        {({ utilisateurs }) => (
          <Tableau
            legende="Comptes de connexion"
            lignes={utilisateurs}
            cle={(c) => c.employe_id}
            colonnes={[
              { titre: "Nom", valeur: (c) => c.nom },
              { titre: "Adresse e-mail", valeur: (c) => c.email },
              { titre: "Rôle", valeur: (c) => ROLES[c.role] },
              { titre: "État", valeur: (c) => (c.actif ? "Actif" : "Désactivé") },
              {
                titre: "Actions",
                valeur: (c) =>
                  c.employe_id === moi.employe_id ? (
                    "Votre compte"
                  ) : (
                    <div className="actions">
                      <button type="button" className="lien" aria-label={`Modifier le compte de ${c.nom}`} onClick={() => setFenetre({ action: "modifier", compte: c })}>
                        Modifier
                      </button>
                      <button
                        type="button"
                        className="lien"
                        aria-label={`${c.actif ? "Désactiver" : "Réactiver"} le compte de ${c.nom}`}
                        onClick={() => setFenetre({ action: "activer", compte: c })}
                      >
                        {c.actif ? "Désactiver" : "Réactiver"}
                      </button>
                    </div>
                  ),
              },
            ]}
          />
        )}
      </Resultat>
      {fenetre?.action === "creer" && <CreationCompte surFermer={fermer} surFin={terminer} />}
      {fenetre?.action === "modifier" && <ModificationCompte compte={fenetre.compte} surFermer={fermer} surFin={terminer} />}
      {fenetre?.action === "activer" && (
        <Confirmation
          titre={`${fenetre.compte.actif ? "Désactiver" : "Réactiver"} le compte de ${fenetre.compte.nom} ?`}
          action={fenetre.compte.actif ? "Désactiver le compte" : "Réactiver le compte"}
          danger={fenetre.compte.actif}
          surFermer={fermer}
          surConfirmer={async () => {
            await api.modifier(`/api/utilisateurs/${fenetre.compte.employe_id}`, { actif: !fenetre.compte.actif });
            annoncer(`Compte de ${fenetre.compte.nom} ${fenetre.compte.actif ? "désactivé" : "réactivé"}.`);
            lecture.relire();
          }}
        >
          <p>
            {fenetre.compte.actif
              ? "Cette personne ne pourra plus se connecter. Son dossier et ses demandes sont gardés."
              : "Cette personne pourra de nouveau se connecter."}
          </p>
        </Confirmation>
      )}
    </Page>
  );
}

type Props = { surFermer: () => void; surFin: () => void };

function PiedFormulaire({ erreur, enCours, action, surFermer }: { erreur: string | null; enCours: boolean; action: string; surFermer: () => void }) {
  return (
    <>
      {erreur && (
        <p className="texte-erreur" role="alert">
          {erreur}
        </p>
      )}
      <div className="actions">
        <button type="button" className="bouton bouton-secondaire" onClick={surFermer} disabled={enCours}>
          Annuler
        </button>
        <button type="submit" className="bouton" disabled={enCours}>
          {enCours ? "Enregistrement…" : action}
        </button>
      </div>
    </>
  );
}

function ModificationCompte({ compte, surFermer, surFin }: Props & { compte: Compte }) {
  const { enCours, erreur, lancer } = useAction();
  const annoncer = useAnnonce();
  return (
    <Dialogue titre={`Modifier le compte de ${compte.nom}`} surFermer={() => !enCours && surFermer()}>
      <form
        className="formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          if (enCours) return;
          const lire = new FormData(e.currentTarget);
          const [role, motDePasse] = [lire.get("role") as Role, String(lire.get("mot_de_passe"))];
          void lancer(async () => {
            await api.modifier(`/api/utilisateurs/${compte.employe_id}`, {
              ...(role !== compte.role && { role }),
              ...(motDePasse && { mot_de_passe: motDePasse }),
            });
            annoncer(`Compte de ${compte.nom} enregistré.`);
            surFin();
          });
        }}
      >
        <ChampListe libelle="Rôle" name="role" options={ROLES} defaultValue={compte.role} />
        <ChampTexte
          libelle="Nouveau mot de passe (facultatif)"
          name="mot_de_passe"
          type="password"
          autoComplete="new-password"
          minLength={MOT_DE_PASSE_MIN}
          aide={`${MOT_DE_PASSE_MIN} caractères au minimum. Laissez vide pour garder l'actuel.`}
        />
        <PiedFormulaire erreur={erreur} enCours={enCours} action="Enregistrer le compte" surFermer={surFermer} />
      </form>
    </Dialogue>
  );
}

function CreationCompte({ surFermer, surFin }: Props) {
  const { enCours, erreur, lancer } = useAction();
  const annoncer = useAnnonce();
  const services = useServices();
  const [type, setType] = useState<TypeContrat>("CDI");
  const [embauche, setEmbauche] = useState(aujourdhui());

  function creer(formulaire: HTMLFormElement) {
    const lire = new FormData(formulaire);
    const texte = (champ: string) => String(lire.get(champ)).trim();
    const saisie: SaisieCompte = {
      prenom: texte("prenom"),
      nom: texte("nom"),
      email: texte("email"),
      mot_de_passe: String(lire.get("mot_de_passe")),
      role: texte("role") as Role,
      service_id: Number(texte("service_id")),
      poste: texte("poste"),
      type_contrat: type,
      date_embauche: embauche,
      salaire: Number(texte("salaire")),
      solde: Number(texte("solde")),
      ...(type === "CDD" && { date_fin: texte("date_fin") }),
    };
    void lancer(async () => {
      await api.poster("/api/utilisateurs", saisie);
      annoncer(`Compte de ${saisie.prenom} ${saisie.nom} créé.`);
      surFin();
    });
  }

  return (
    <Dialogue titre="Créer un compte" surFermer={() => !enCours && surFermer()}>
      <form
        className="formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          if (!enCours) creer(e.currentTarget);
        }}
      >
        <div className="champs-cote-a-cote">
          <ChampTexte libelle="Prénom" name="prenom" required maxLength={50} autoComplete="off" />
          <ChampTexte libelle="Nom" name="nom" required maxLength={50} autoComplete="off" />
        </div>
        <ChampTexte libelle="Adresse e-mail" name="email" type="email" required autoComplete="off" />
        <ChampTexte
          libelle="Mot de passe provisoire"
          name="mot_de_passe"
          type="password"
          required
          minLength={MOT_DE_PASSE_MIN}
          autoComplete="new-password"
          aide={`${MOT_DE_PASSE_MIN} caractères au minimum.`}
        />
        <div className="champs-cote-a-cote">
          <ChampListe libelle="Rôle" name="role" options={ROLES} defaultValue="employe" />
          <ChampListe libelle="Service" name="service_id" required vide="Choisir un service" options={services} defaultValue="" />
        </div>
        <ChampTexte libelle="Poste" name="poste" required maxLength={100} />
        <div className="champs-cote-a-cote">
          <ChampListe libelle="Contrat" options={CONTRATS} value={type} onChange={(e) => setType(e.target.value as TypeContrat)} />
          <ChampTexte libelle="Date d'embauche" type="date" required value={embauche} onChange={(e) => setEmbauche(e.target.value)} />
          {type === "CDD" && <ChampTexte libelle="Fin du contrat" name="date_fin" type="date" required min={embauche} />}
        </div>
        <div className="champs-cote-a-cote">
          <ChampTexte libelle="Salaire mensuel (MAD)" name="salaire" type="number" required min={1} step={1} />
          <ChampTexte libelle="Solde de congé (jours)" name="solde" type="number" required min={0} step={0.5} defaultValue={0} />
        </div>
        <PiedFormulaire erreur={erreur} enCours={enCours} action="Créer le compte" surFermer={surFermer} />
      </form>
    </Dialogue>
  );
}
