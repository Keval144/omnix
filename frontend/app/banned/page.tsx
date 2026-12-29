import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BannedView } from "@/features/auth/components/banned-view";
import { getUserBanState } from "@/lib/admin/auth";
import { getSession } from "@/lib/get-session";

export const metadata: Metadata = {
  title: "Account Suspended",
  description: "Your Omnix account has been dropped from production.",
  robots: { index: false, follow: false },
};

export default async function BannedPage() {
  const session = await getSession();

  if (!session?.user?.id) {
    redirect("/sign-in");
  }

  const banState = await getUserBanState(session.user.id);
  if (!banState.banned) {
    redirect("/dashboard");
  }

  return (
    <BannedView
      email={session.user.email}
      reason={banState.reason}
      expiresAt={banState.expiresAt}
      isTemporary={Boolean(banState.expiresAt)}
    />
  );
}
