import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import { createAppServices, ServicesProvider } from "./app/services";
import ErrorBoundary from "./components/ErrorBoundary";
import StorageGate from "./components/StorageGate";
import "./index.css";

const services = createAppServices();

// Hash routing (#/settings) keeps refreshes working on GitHub Pages, which has no server-side routing.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <ServicesProvider services={services}>
        <HashRouter>
          <StorageGate>
            <App />
          </StorageGate>
        </HashRouter>
      </ServicesProvider>
    </ErrorBoundary>
  </StrictMode>,
);
