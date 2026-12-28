"use client";

import { createContext, type ReactNode, useContext, useEffect } from "react";
import { getPostHogClient } from "@/lib/analytics";

export type CurrentUserInfo = {
  id: string;
  name: string;
  email: string;
  avatar: string;
};

const CurrentUserContext = createContext<CurrentUserInfo | null>(null);

export function CurrentUserProvider({
  user,
  children,
}: {
  user: CurrentUserInfo;
  children: ReactNode;
}) {
  useEffect(() => {
    const identify = () => {
      const posthog = getPostHogClient();
      if (!posthog) return;
      posthog.identify(user.id, {
        email: user.email,
        name: user.name,
      });
    };

    identify();
    window.addEventListener("omnix:posthog-ready", identify);
    return () => {
      window.removeEventListener("omnix:posthog-ready", identify);
    };
  }, [user.email, user.id, user.name]);

  return (
    <CurrentUserContext.Provider value={user}>
      {children}
    </CurrentUserContext.Provider>
  );
}

export function useCurrentUser(): CurrentUserInfo | null {
  return useContext(CurrentUserContext);
}
