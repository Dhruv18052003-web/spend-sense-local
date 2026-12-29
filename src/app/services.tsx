import { createContext, useContext, type ReactNode } from "react";
import { createDb, type SpendSenseDb } from "../db/schema";
import { createChatService, createOpenAiPort, type AiPort, type ChatService } from "../services/chat";
import { createLedger, type Ledger } from "../services/ledger";
import { createSettings, type Settings } from "../services/settings";

export interface AppServices {
  db: SpendSenseDb;
  ledger: Ledger;
  settings: Settings;
  chat: ChatService;
}

export function createAppServices(options: { dbName?: string; now?: () => Date; kdfIterations?: number; ai?: AiPort } = {}): AppServices {
  const db = createDb(options.dbName);
  const ledger = createLedger(db, { now: options.now });
  const settings = createSettings(db, { kdfIterations: options.kdfIterations });
  return { db, ledger, settings, chat: createChatService({ ledger, settings, ai: options.ai ?? createOpenAiPort(settings) }) };
}

const ServicesContext = createContext<AppServices | null>(null);

export function ServicesProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error("useServices must be used inside ServicesProvider");
  return services;
}
