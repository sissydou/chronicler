import { createContext, useContext } from "react";
import type { useChroniclerApp } from "../../hooks/useChroniclerApp";

export type App = ReturnType<typeof useChroniclerApp>;
export const AppContext = createContext<App | null>(null);

/** Everything the app knows and can do, for any page. */
export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp must be used inside the app");
  return app;
}
