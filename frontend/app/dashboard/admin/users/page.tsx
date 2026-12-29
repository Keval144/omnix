import { AdminRefreshButton } from "@/features/admin/components/admin-action-buttons";
import { AdminPageHeader } from "@/features/admin/components/admin-primitives";
import { UsersTableClient } from "@/features/admin/components/users-table-client";
import { requireAdminPage } from "@/lib/admin/auth";
import { getCachedAdminUsersFirstPage } from "@/lib/admin/queries";

export default async function AdminUsersPage() {
  const admin = await requireAdminPage();
  const data = await getCachedAdminUsersFirstPage();

  return (
    <>
      <AdminPageHeader
        title="Users & Moderation"
        description="Inspect newly registered users, auth providers, token consumption, roles, bulk actions, and impersonation."
        actions={<AdminRefreshButton />}
      />
      <UsersTableClient
        initialUsers={data.users}
        initialTotal={data.total}
        initialTotalPages={data.totalPages}
        initialNextCursor={data.nextCursor}
        currentAdminId={admin.id}
        currentAdminIsSuperAdmin={admin.isSuperAdmin}
      />
    </>
  );
}
