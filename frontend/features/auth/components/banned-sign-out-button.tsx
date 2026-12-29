"use client";

import { Loader2, LogOut } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/shadcn-ui/button";
import { clearAuthTokenCache } from "@/lib/api";
import { authClient } from "@/lib/auth/client";

export function BannedSignOutButton() {
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      clearAuthTokenCache();
      await authClient.signOut();
    } catch {
      // Redirect regardless so user is not stuck on the page.
    } finally {
      window.location.assign("/sign-in");
    }
  };

  return (
    <Button
      type="button"
      variant="default"
      disabled={signingOut}
      onClick={() => void handleSignOut()}
      className="cursor-pointer gap-2"
    >
      {signingOut ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <LogOut className="h-4 w-4" />
      )}
      {signingOut ? "Signing out..." : "Sign out"}
    </Button>
  );
}
