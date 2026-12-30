import { useState } from "react";
import { Link } from "react-router";

import { api } from "../../api/client";
import { useAction, useLecture } from "../../api/requetes";
import type { Contrat, Demande, Dossier as Donnees } from "../../api/types";
import { Attestation } from "../../composants/Attestation";
import { Carreau, choisirMatiere } from "../../composants/Carreau";
import { ChampTexte, montrerPremiereErreur } from "../../composants/Champ";
import { BoutonAttestation } from "../../composants/Demandes";
import { EtatVide, Resultat } from "../../composants/Etats";
import { Bascule, Page, Section } from "../../composants/Page";
import { ecrireJour } from "../../outils/dates";
import { compter, ecrireAnciennete, nommerDemande, STATUTS } from "../../outils/libelles";

/** Dossier de la personne connectée, avec ses attestations. */
export function Dossier() {
  const lecture = useLecture<Donnees>("/api/dossier");
  const attestations = useLecture<{ demandes: Demande[] }>("/api/demandes?type=attestation");
  const [choisie, setChoisie] = useState<number | null>(null);
  const contrat = lecture.donnees?.contrat;
  const liste = attestations.donnees?.demandes.filter((d) => d.statut !== "annulee") ?? [];
  const pretes = liste.filter((d) => d.attestation);
  const montree = pretes.find((d) => d.id === choisie) ?? pretes[0];
  return (
    <Page
      onglet="Mon dossier"
      titre={lecture.donnees?.utilisateur.nom ?? "Mon dossier"}
      intro={contrat && `${contrat.poste}, service ${contrat.service}. ${ecrireAnciennete(contrat.anciennete_mois)} d'ancienneté.`}
    >
      <Resultat lecture={lecture}>
        {({ utilisateur, contrat, soldes }) => (
          <div className="deux-colonnes">
            <div>
              <Section titre="Mon contrat">
                <FicheContrat email={utilisateur.email} contrat={contrat} conges={soldes.find((s) => s.type_conge === "annuel")?.disponible} />
                <p className="aide">Ces informations sont visibles par vous et par le service RH.</p>
              </Section>
              <Section titre="Mes attestations">
                <Resultat lecture={attestations}>
                  {() =>
                    liste.length ? (
                      <ul className="demandes demandes-serrees">
                        {liste.map((demande) => (
                          <li key={demande.id}>
                            <button
                              type="button"
                              className="demande"
                              disabled={!demande.attestation}
                              aria-pressed={demande.id === montree?.id}
                              onClick={() => setChoisie(demande.id)}
                            >
                              <Carreau matiere={choisirMatiere("attestation", demande.statut)} rang={demande.id} />
                              <span className="demande-texte">
                                <strong>{nommerDemande(demande)}</strong>
                                <span>{[demande.motif, ecrireJour(demande.creee_le)].filter(Boolean).join(", ")}</span>
                                {demande.statut === "refusee" && demande.decision?.commentaire && <span>« {demande.decision.commentaire} »</span>}
                              </span>
                              <span className="statut" data-statut={demande.statut}>
                                {demande.attestation ? "Prête" : STATUTS[demande.statut]}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <EtatVide titre="Aucune attestation demandée" />
                    )
                  }
                </Resultat>
              </Section>
              <NouvelleAttestation surEnvoi={attestations.relire} />
            </div>
            {montree && (
              <Section titre="Prête à envoyer" actions={<BoutonAttestation key={montree.id} demande={montree} />}>
                <Attestation
                  type={montree.sous_type}
                  nom={utilisateur.nom}
                  contrat={contrat}
                  signature={{ code: montree.attestation!.code, date: montree.attestation!.emise_le, par: montree.decision?.validateur ?? "Service RH" }}
                />
                <p className="aide">
                  La personne qui la reçoit peut contrôler le code sur la <Link to={`/verifier/${montree.attestation!.code}`}>page de vérification</Link>.
                </p>
              </Section>
            )}
          </div>
        )}
      </Resultat>
    </Page>
  );
}

export function FicheContrat({ email, contrat, conges }: Readonly<{ email: string; contrat: Contrat; conges?: number }>) {
  const [visible, setVisible] = useState(false);
  const lignes: [string, string | null | undefined][] = [
    ["Contrat", contrat.type_contrat],
    ["Date d'embauche", ecrireJour(contrat.date_embauche)],
    ["Fin du contrat", contrat.date_fin && ecrireJour(contrat.date_fin)],
    ["Manager", contrat.manager],
    ["E-mail", email],
    ["Congés", conges === undefined ? null : compter(conges, "jour disponible", "jours disponibles")],
  ];
  return (
    <dl className="fiche">
      {lignes
        .filter(([, valeur]) => valeur)
        .map(([titre, valeur]) => (
          <div key={titre}>
            <dt>{titre}</dt>
            <dd>{valeur}</dd>
          </div>
        ))}
      <div>
        <dt>Salaire mensuel</dt>
        <dd className="actions">
          {visible ? `${contrat.salaire.toLocaleString("fr-FR")} MAD` : <span aria-label="Masqué">••••••</span>}
          {/* Le salaire reste caché tant qu'on ne le demande pas : quelqu'un peut regarder l'écran. */}
          <button type="button" className="lien" onClick={() => setVisible(!visible)}>
            {visible ? "Masquer" : "Afficher"}
            <span className="masque"> le salaire</span>
          </button>
        </dd>
      </div>
    </dl>
  );
}

function NouvelleAttestation({ surEnvoi }: Readonly<{ surEnvoi: () => void }>) {
  const [type, setType] = useState<"travail" | "salaire">("travail");
  const [motif, setMotif] = useState("");
  const [manque, setManque] = useState(false);
  const [envoyee, setEnvoyee] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  return (
    <Section titre="En demander une autre">
      <form
        className="formulaire"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (enCours) return;
          setManque(!motif.trim());
          if (!motif.trim()) return montrerPremiereErreur(e.currentTarget);
          void lancer(async () => {
            const { demande } = await api.poster<{ demande: Demande }>("/api/demandes", { type: "attestation", sous_type: type, dates: [], motif: motif.trim() });
            setMotif("");
            setEnvoyee(demande.numero);
            surEnvoi();
          });
        }}
      >
        <Bascule libelle="Type d'attestation" valeur={type} surChoix={setType} options={[["travail", "De travail"], ["salaire", "De salaire"]]} />
        <ChampTexte
          libelle="Pour quoi faire ?"
          placeholder="Dossier de location, banque"
          maxLength={500}
          value={motif}
          onChange={(e) => {
            setMotif(e.target.value);
            setEnvoyee(null);
          }}
          erreur={manque && !motif.trim() ? "Dites à quoi servira l'attestation." : null}
        />
        {erreur && (
          <p className="texte-erreur" role="alert">
            {erreur}
          </p>
        )}
        <div className="actions">
          <button type="submit" className="bouton" disabled={enCours}>
            {enCours ? "Envoi…" : "Demander l'attestation"}
          </button>
          <output>{envoyee && `Demande ${envoyee} envoyée au service RH.`}</output>
        </div>
      </form>
    </Section>
  );
}
