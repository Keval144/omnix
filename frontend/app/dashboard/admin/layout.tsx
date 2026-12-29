import type { Metadata } from "next";
import { connection } from "next/server";
import { requireAdminPage } from "@/lib/admin/auth";

export const metadata: Metadata = {
  title: "Admin Console",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  await requireAdminPage();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1 pt-3 pb-8 sm:px-2 sm:pt-4">
      <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-4 sm:gap-6">
        {children}
      </div>
    </div>
  );
}
