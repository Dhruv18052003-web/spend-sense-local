import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { createAppServices, ServicesProvider, type AppServices } from "../app/services";
import type { AiPort } from "../services/chat";

let n = 0;

/** A fresh in-memory app: its own database, a fast key-derivation setting, optionally a finished setup. */
export async function renderApp(path = "/", options: { profile?: boolean; services?: AppServices; ai?: AiPort; key?: boolean } = {}) {
  const services = options.services ?? createAppServices({ dbName: `ui-${++n}-${Math.random()}`, kdfIterations: 1000, ai: options.ai });
  if (options.key) await services.settings.saveApiKey("sk-test-0123456789abcdefghij");
  if (options.profile !== false && !(await services.ledger.getProfile())) {
    await services.ledger.createProfile({ name: "Dhruv", currency: "INR", timeZone: "UTC", startingBalanceCents: 500000 });
  }
  const view = render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </ServicesProvider>,
  );
  return { services, ...view };
}
