import type { Role } from "../api/types";
import { Dossier } from "../pages/rh/Dossier";
import { Employes } from "../pages/rh/Employes";
import { Formations } from "../pages/rh/Formations";
import { GestionDemandes } from "../pages/rh/GestionDemandes";
import { MonAnnee } from "../pages/rh/MonAnnee";
import { MonEquipe } from "../pages/rh/MonEquipe";
import { Sessions } from "../pages/rh/Sessions";
import { VerifierAttestation } from "../pages/rh/VerifierAttestation";
import type { PageRoute } from "./types";

const TOUS: Role[] = ["employe", "manager", "rh"];
const RH: Role[] = ["rh"];

/** Écrans RH (lot B4), dans l'ordre du menu. La page de connexion est dans App.tsx. */
export const routesEspace: PageRoute[] = [
  { chemin: "/equipe", lien: "/equipe", titre: "Mon équipe", element: <MonEquipe />, roles: ["manager"], menu: "espace", zone: "equipe" },
  { chemin: "/annee", lien: "/annee", titre: "Mon année", element: <MonAnnee />, roles: TOUS, menu: "espace" },
];

export const routesRH: PageRoute[] = [
  { chemin: "/formations", lien: "/formations", titre: "Formations", element: <Formations />, roles: TOUS, menu: "espace", zone: "formation" },
  { chemin: "/dossier", lien: "/dossier", titre: "Mon dossier", element: <Dossier />, roles: TOUS, menu: "espace" },
  { chemin: "/gestion/demandes", lien: "/gestion/demandes", titre: "Demandes", element: <GestionDemandes />, roles: RH, menu: "gestion", zone: "gestion" },
  { chemin: "/gestion/employes/:id?", lien: "/gestion/employes", titre: "Employés", element: <Employes />, roles: RH, menu: "gestion", zone: "gestion" },
  { chemin: "/gestion/sessions", lien: "/gestion/sessions", titre: "Sessions", element: <Sessions />, roles: RH, menu: "gestion", zone: "formation" },
  { chemin: "/verifier/:code?", titre: "Vérifier une attestation", element: <VerifierAttestation />, roles: TOUS, publique: true },
];
