import { AdminPageHeader } from "@/features/admin/components/admin-primitives";
import { UsersTableClient } from "@/features/admin/components/users-table-client";
import { requireAdminPage } from "@/lib/admin/auth";
import { getAdminUsers } from "@/lib/admin/queries";

export default async function AdminUsersPage() {
  await requireAdminPage();
  const data = await getAdminUsers({ page: 1, pageSize: 25 });

  return (
    <>
      <AdminPageHeader
        title="Users & Moderation"
        description="Inspect newly registered users, auth providers, token consumption, and ban abusive accounts."
      />
      <UsersTableClient
        initialUsers={data.users}
        initialTotal={data.total}
        initialTotalPages={data.totalPages}
      />
    </>
  );
}
