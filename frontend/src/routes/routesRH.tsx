import type { Role } from "../api/types";
import { Calendrier } from "../pages/rh/Calendrier";
import { CalendrierEquipe } from "../pages/rh/CalendrierEquipe";
import { Demandes } from "../pages/rh/Demandes";
import { Dossier } from "../pages/rh/Dossier";
import { EspaceManager } from "../pages/rh/EspaceManager";
import { Formations } from "../pages/rh/Formations";
import { GestionComptes } from "../pages/rh/GestionComptes";
import { GestionDossier, GestionDossiers } from "../pages/rh/GestionDossiers";
import { GestionFormations } from "../pages/rh/GestionFormations";
import { NouvelleDemande } from "../pages/rh/NouvelleDemande";
import { TableauDeBord } from "../pages/rh/TableauDeBord";
import { ToutesDemandes } from "../pages/rh/ToutesDemandes";
import { VerifierAttestation } from "../pages/rh/VerifierAttestation";
import type { PageRoute } from "./types";

const TOUS: Role[] = ["employe", "manager", "rh"];
const VALIDATEURS: Role[] = ["manager", "rh"];
const RH: Role[] = ["rh"];

/** Écrans RH (lot B4). La page de connexion est dans App.tsx. */
export const routesRH: PageRoute[] = [
  { chemin: "/tableau-de-bord", titre: "Tableau de bord", element: <TableauDeBord />, roles: TOUS, groupe: "Mon espace" },
  { chemin: "/demandes", titre: "Mes demandes", element: <Demandes />, roles: TOUS, groupe: "Mon espace" },
  { chemin: "/demandes/nouvelle", titre: "Faire une demande", element: <NouvelleDemande />, roles: TOUS },
  { chemin: "/calendrier", titre: "Mon calendrier", element: <Calendrier />, roles: TOUS, groupe: "Mon espace" },
  { chemin: "/formations", titre: "Formations", element: <Formations />, roles: TOUS, groupe: "Mon espace" },
  { chemin: "/dossier", titre: "Mon dossier", element: <Dossier />, roles: TOUS, groupe: "Mon espace" },
  { chemin: "/equipe/demandes", titre: "Demandes à valider", element: <EspaceManager />, roles: VALIDATEURS, groupe: "Équipe" },
  { chemin: "/equipe/calendrier", titre: "Calendrier d'équipe", element: <CalendrierEquipe />, roles: VALIDATEURS, groupe: "Équipe" },
  { chemin: "/gestion/demandes", titre: "Toutes les demandes", element: <ToutesDemandes />, roles: RH, groupe: "Gestion RH" },
  { chemin: "/gestion/dossiers", titre: "Dossiers", element: <GestionDossiers />, roles: RH, groupe: "Gestion RH" },
  { chemin: "/gestion/dossiers/:id", titre: "Dossier d'un employé", element: <GestionDossier />, roles: RH },
  { chemin: "/gestion/formations", titre: "Sessions de formation", element: <GestionFormations />, roles: RH, groupe: "Gestion RH" },
  { chemin: "/gestion/comptes", titre: "Comptes", element: <GestionComptes />, roles: RH, groupe: "Gestion RH" },
  { chemin: "/verifier", titre: "Vérifier une attestation", element: <VerifierAttestation />, roles: TOUS, publique: true },
  { chemin: "/verifier/:code", titre: "Vérifier une attestation", element: <VerifierAttestation />, roles: TOUS, publique: true },
];
