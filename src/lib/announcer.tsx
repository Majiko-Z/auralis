import { createContext, useContext, type ReactNode } from "react";

const AnnouncerContext = createContext<(message: string) => void>(() => undefined);

export function AnnouncerProvider({
  announce,
  children,
}: {
  announce: (message: string) => void;
  children: ReactNode;
}) {
  return <AnnouncerContext.Provider value={announce}>{children}</AnnouncerContext.Provider>;
}

export function useAnnounce() {
  return useContext(AnnouncerContext);
}
