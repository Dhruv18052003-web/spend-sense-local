import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import { createAppServices, ServicesProvider } from "./app/services";
import "./index.css";

const services = createAppServices();

// Hash routing (#/settings) keeps refreshes working on GitHub Pages, which has no server-side routing.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ServicesProvider services={services}>
      <HashRouter>
        <App />
      </HashRouter>
    </ServicesProvider>
  </StrictMode>,
);
