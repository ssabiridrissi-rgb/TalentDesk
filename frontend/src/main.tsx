import "@fontsource-variable/source-sans-3";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";

import { App } from "./App";
import { FournisseurSession } from "./api/session";
import { FournisseurAnnonces } from "./composants/Annonces";
import "./theme.css";
import "./structure.css";

createRoot(document.getElementById("racine")!).render(
  <StrictMode>
    <BrowserRouter>
      <FournisseurSession>
        <FournisseurAnnonces>
          <App />
        </FournisseurAnnonces>
      </FournisseurSession>
    </BrowserRouter>
  </StrictMode>,
);
