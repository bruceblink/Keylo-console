import { describe, expect, it } from 'vitest'

import { directoryAnnouncementSchema, directoryMemberSchema } from './directory-query'
import { located, spec, specification } from './openapi-pairing'

const operations = [
  [
    'listOrganizationMembers',
    '/organizations/{organization_id}/members',
    'organization.members.read',
    'MemberStatus',
  ],
  [
    'listOrganizationRoles',
    '/organizations/{organization_id}/roles',
    'organization.roles.read',
    'RoleStatus',
  ],
  [
    'listOrganizationRoleMembers',
    '/organizations/{organization_id}/roles/{role_id}/members',
    'organization.roles.read',
    'MemberStatus',
  ],
  [
    'listOrganizationFiles',
    '/organizations/{organization_id}/files',
    'organization.files.read',
    '',
  ],
  [
    'listPlatformAnnouncements',
    '/platform/announcements',
    'platform.announcements.read',
    'AnnouncementStatusFilter',
  ],
  [
    'listOrganizationAnnouncements',
    '/organizations/{organization_id}/announcements',
    'organization.announcements.read',
    'AnnouncementStatusFilter',
  ],
  ['listPublishedAnnouncements', '/published-announcements', undefined, ''],
  [
    'listPublishedOrganizationAnnouncements',
    '/organizations/{organization_id}/published-announcements',
    undefined,
    '',
  ],
  ['listPlatformParameters', '/platform/parameters', 'platform.parameters.read', ''],
  [
    'listOrganizationParameters',
    '/organizations/{organization_id}/parameters',
    'organization.parameters.read',
    '',
  ],
] as const

describe.skipIf(!specification)('业务目录接口配对', () => {
  it('核对所有路径、权限和查询参数', () => {
    for (const [id, expectedPath, permission, status] of operations) {
      const { path, method, operation } = located(id)
      expect(path).toBe(expectedPath)
      expect(method).toBe('get')
      expect(operation['x-required-permission']).toBe(permission)
      expect(operation.parameters).toEqual(
        ['Page', 'PageSize', 'DirectoryQ', ...(status ? [status] : [])].map((name) => ({
          $ref: `#/components/parameters/${name}`,
        })),
      )
    }
  })

  it('核对搜索词限制和各状态枚举', () => {
    const parameters = spec().components.parameters
    expect(parameters.DirectoryQ).toMatchObject({
      name: 'q',
      in: 'query',
      schema: { type: 'string', minLength: 1, maxLength: 100 },
    })
    const member = directoryMemberSchema.shape.status.unwrap().options
    const announcement = directoryAnnouncementSchema.shape.status.unwrap().options
    expect(parameters.MemberStatus).toMatchObject({ name: 'status', schema: { enum: member } })
    expect(parameters.RoleStatus).toMatchObject({ name: 'status', schema: { enum: member } })
    expect(parameters.AnnouncementStatusFilter).toMatchObject({
      name: 'status',
      schema: { enum: announcement },
    })
  })
})
