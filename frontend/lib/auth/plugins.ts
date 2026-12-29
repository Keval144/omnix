import { nextCookies } from "better-auth/next-js";
import { admin, jwt } from "better-auth/plugins";
import { adminAc, defaultAc, userAc } from "better-auth/plugins/admin/access";

const superadminAc = defaultAc.newRole({
  user: [
    "create",
    "list",
    "set-role",
    "ban",
    "impersonate",
    "impersonate-admins",
    "delete",
    "set-password",
    "get",
    "update",
  ],
  session: ["list", "revoke", "delete"],
});

export const authPlugins = [
  nextCookies(),
  admin({
    defaultRole: "user",
    adminRoles: ["admin", "superadmin"],
    roles: {
      user: userAc,
      admin: adminAc,
      superadmin: superadminAc,
    },
  }),
  jwt(),
];
