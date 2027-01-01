import { m } from '@/paraglide/messages.js'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { AccountPermissions } from './account'
import { groupAccountPermissions } from './account-permission-groups'
import { organizationPermissionSchema, sessionSchema, type Session } from './contracts'

const platformSession: Session = {
  user: { id: 'user', name: 'Example' },
  organizations: [],
  permissions: [],
  platform_permissions: ['platform.parameters.read'],
  csrf_token: 'test',
}

it('平台身份写权限按资源分组并说明现有操作', () => {
  const permissions = [
    'platform.identity_sources.write',
    'platform.workload_identities.write',
  ] as const
  expect(groupAccountPermissions(permissions).map(({ id }) => id)).toEqual([
    'identity_sources',
    'workload_identities',
  ])
  const html = renderToStaticMarkup(
    <AccountPermissions
      session={{ ...platformSession, platform_permissions: [...permissions] }}
      locked={false}
    />,
  )
  expect(html).toContain('创建、编辑和启停平台身份源')
  expect(html).toContain('创建、停用和撤销平台工作负载身份绑定')
})

it('平台 CA 写权限说明同时列出允许的创建和状态操作', () => {
  const html = renderToStaticMarkup(
    <AccountPermissions
      session={{
        ...platformSession,
        platform_permissions: [
          'platform.private_ca.trust_domains.write',
          'platform.private_ca.profiles.write',
        ],
      }}
      locked={false}
    />,
  )
  expect(html).toContain('创建和停用平台信任域')
  expect(html).toContain('创建和激活平台证书签发策略')
})

it('无组织的平台账号单独显示平台权限', () => {
  const html = renderToStaticMarkup(<AccountPermissions session={platformSession} locked={false} />)
  expect(html).toContain(m.keylo_platform_permissions())
  expect(html).toContain(m.keylo_perm_parameters_read())
  expect(html).toContain(m.keylo_no_permissions())
})

it('同时显示组织和平台权限，并在会话锁定时隐藏权限', () => {
  const session: Session = {
    ...platformSession,
    organizations: [{ id: 'org', name: 'Organization' }],
    active_organization_id: 'org',
    permissions: ['organization.members.read'],
  }
  const html = renderToStaticMarkup(<AccountPermissions session={session} locked={false} />)
  expect(html).toContain(m.keylo_perm_members())
  expect(html).toContain(m.keylo_perm_parameters_read())
  const locked = renderToStaticMarkup(<AccountPermissions session={session} locked />)
  expect(locked).not.toContain(m.keylo_perm_members())
  expect(locked).not.toContain(m.keylo_perm_parameters_read())
})

it('按业务领域收纳每项权限，分组保留原始权限且不混合范围', () => {
  const permissions = organizationPermissionSchema.options
  const groups = groupAccountPermissions(permissions)
  expect(groups.every((group) => group.id !== 'other')).toBe(true)
  expect(groups.flatMap((group) => group.permissions).sort()).toEqual([...permissions].sort())
  expect(groups.find((group) => group.id === 'members')?.permissions).toEqual([
    'organization.invitations.create',
    'organization.members.read',
    'organization.members.roles.read',
    'organization.members.roles.write',
  ])
  expect(groupAccountPermissions(['platform.parameters.read'])[0].permissions).toEqual([
    'platform.parameters.read',
  ])
  expect(groupAccountPermissions([])).toEqual([])
  const platform = sessionSchema.shape.platform_permissions.element.options
  expect(groupAccountPermissions(platform).every((group) => group.id !== 'other')).toBe(true)
  expect(
    groupAccountPermissions(platform)
      .flatMap((group) => group.permissions)
      .sort(),
  ).toEqual([...platform].sort())
  const shared = groupAccountPermissions([
    'organization.parameters.read',
    'platform.parameters.read',
  ])
  expect(shared.map(({ scope, id }) => [scope, id])).toEqual([
    ['organization', 'parameters'],
    ['platform', 'parameters'],
  ])
})

it('默认折叠权限组，展示数量并在锁定时隐藏分组', () => {
  const session: Session = {
    ...platformSession,
    organizations: [{ id: 'org', name: 'Organization' }],
    active_organization_id: 'org',
    permissions: ['organization.members.read', 'organization.invitations.create'],
  }
  const html = renderToStaticMarkup(<AccountPermissions session={session} locked={false} />)
  expect(html.match(/<details/g)).toHaveLength(2)
  expect(html).not.toMatch(/<details[^>]*\bopen/)
  expect(html).toContain(m.keylo_members_page())
  expect(html).toContain(m.keylo_permission_group_count({ count: 2 }))
  expect(renderToStaticMarkup(<AccountPermissions session={session} locked />)).not.toContain(
    '<details',
  )
})
