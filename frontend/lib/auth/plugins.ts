import { nextCookies } from "better-auth/next-js";
import { admin, jwt } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";

export const authPlugins = [
  nextCookies(),
  admin({
    defaultRole: "user",
    adminRoles: ["admin", "superadmin"],
    roles: {
      user: userAc,
      admin: adminAc,
      superadmin: adminAc,
    },
  }),
  jwt(),
];
