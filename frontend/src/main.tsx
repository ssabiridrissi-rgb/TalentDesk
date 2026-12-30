import "@fontsource-variable/instrument-sans";
import "@fontsource/kufam/latin-700.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";

import { App } from "./App";
import { FournisseurSession } from "./api/session";
import { FournisseurAnnonces } from "./composants/Annonces";
import "./style/base.css";
import "./style/carreaux.css";
import "./style/pages.css";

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
