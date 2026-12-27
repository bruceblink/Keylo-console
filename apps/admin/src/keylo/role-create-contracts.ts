import { z } from 'zod'

import { organizationPermissionSchema, roleSchema } from './contracts'

const delegablePermission = organizationPermissionSchema.exclude([
  'organization.roles.create',
  'organization.roles.write',
  'organization.members.roles.write',
])
const permissions = z
  .array(delegablePermission)
  .refine((values) => new Set(values).size === values.length)
const reservedNames = new Set([
  'keylo-console-org-admin',
  'keylo-console-org-member',
  'organization_admin',
  'organization_member',
  'organization administrator',
  'standard member',
  '组织管理员',
  '普通成员',
])
const roleName = z
  .string()
  .refine((name) => !/[\p{Cc}]/u.test(name))
  .transform((name) => name.trim())
  .refine(
    (name) =>
      Array.from(name).length >= 1 &&
      Array.from(name).length <= 80 &&
      !reservedNames.has(name.toLowerCase()),
  )

export const createRoleSchema = z.strictObject({
  name: roleName,
  permissions: permissions.refine((values) => values.length > 0),
})
export const rolePermissionsSchema = z.strictObject({
  permissions: permissions.refine((values) =>
    values.every((value, index) => value === [...values].sort()[index]),
  ),
})
export const roleEditContextSchema = z.strictObject({
  role: roleSchema,
  delegable_permissions: rolePermissionsSchema.shape.permissions,
  direct_member_count: z.number().int().nonnegative(),
})
export type CreateRoleInput = z.infer<typeof createRoleSchema>
export type RoleEditContext = z.infer<typeof roleEditContextSchema>
