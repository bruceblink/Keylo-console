import { m } from '@/paraglide/messages.js'

import type { OrganizationPermission } from './contracts'

/** 按权限所属的管理区域分组，供选择表单和角色详情共用。 */
export function groupRolePermissions(permissions: OrganizationPermission[]) {
  const groups = new Map<string, OrganizationPermission[]>()
  for (const permission of permissions) {
    const title = permissionGroup(permission)
    groups.set(title, [...(groups.get(title) ?? []), permission])
  }
  return groups
}

function permissionGroup(permission: OrganizationPermission) {
  switch (permission.split('.')[1]) {
    case 'invitations':
      return m.keylo_insights_invitations()
    case 'members':
      return m.keylo_members_page()
    case 'roles':
      return m.keylo_roles_page()
    case 'applications':
    case 'oidc_clients':
      return m.keylo_applications_page()
    case 'departments':
      return m.keylo_departments_page()
    case 'audit':
      return m.keylo_audit_page()
    case 'dictionaries':
      return m.keylo_dictionaries_page()
    case 'parameters':
      return m.keylo_parameters_page()
    case 'announcements':
      return m.keylo_announcements_page()
    case 'files':
      return m.keylo_insights_files()
    case 'approvals':
      return m.keylo_approval_page()
    case 'login_statistics':
      return m.keylo_perm_login_statistics()
    case 'dictionary_job_statistics':
      return m.keylo_perm_dictionary_job_statistics()
    case 'dictionary_job_results':
      return m.keylo_insights_jobs()
    default:
      return m.keylo_role_create_permissions()
  }
}
