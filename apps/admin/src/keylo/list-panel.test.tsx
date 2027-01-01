import { m } from '@/paraglide/messages.js'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import {
  ListBody,
  ListCell,
  ListHead,
  ListHeader,
  ListPanel,
  ListPanelFooter,
  ListPanelToolbar,
  ListRow,
  ListStatus,
  ListTable,
} from './list-panel'
import { Pagination, permissionLabel } from './org-ui'
import { RolePermissions } from './role-display'

it('列表保留具名滚动区域、表头、状态和分页语义', () => {
  const html = renderToStaticMarkup(
    <ListPanel>
      <ListPanelToolbar>操作</ListPanelToolbar>
      <ListTable label="成员">
        <ListHeader>
          <ListRow>
            <ListHead>状态</ListHead>
          </ListRow>
        </ListHeader>
        <ListBody>
          <ListRow>
            <ListCell>
              <ListStatus tone="success">启用</ListStatus>
            </ListCell>
          </ListRow>
        </ListBody>
      </ListTable>
      <ListPanelFooter>
        <Pagination
          pagination={{ page: 1, page_size: 20, total: 21, total_pages: 2 }}
          onPageChange={() => {}}
        />
      </ListPanelFooter>
    </ListPanel>,
  )
  expect(html).toContain('role="region" aria-label="成员" tabindex="0"')
  expect(html).toContain('scope="col"')
  expect(html).toContain('<nav')
  expect(html).toContain(m.ui_pagination_previous())
  expect(html).toContain('disabled=""')
  expect(html).toContain('启用')
})

it('组织权限显示用户可读的名称', () => {
  expect(permissionLabel('organization.files.download')).toBe(m.keylo_perm_files_download())
  expect(permissionLabel('organization.approvals.review')).toBe(m.keylo_perm_approvals_review())
  expect(permissionLabel('organization.dictionaries.import')).toBe(
    m.keylo_perm_dictionaries_import(),
  )
})

it('表头和数据单元使用相同的列边线与窄屏间距', () => {
  const html = renderToStaticMarkup(
    <ListPanel>
      <ListTable label="审计">
        <ListHeader>
          <ListRow>
            <ListHead>动作</ListHead>
            <ListHead className="hidden @md/list-panel:table-cell">操作人</ListHead>
            <ListHead>操作</ListHead>
          </ListRow>
        </ListHeader>
        <ListBody>
          <ListRow>
            <ListCell>读取</ListCell>
            <ListCell className="hidden @md/list-panel:table-cell">成员</ListCell>
            <ListCell>详情</ListCell>
          </ListRow>
        </ListBody>
      </ListTable>
    </ListPanel>,
  )
  const cells = [...html.matchAll(/<(?:th|td)\b[^>]*>/g)].map(([cell]) => cell)
  expect(cells).toHaveLength(6)
  for (const cell of cells) {
    expect(cell).toContain(':not(:first-child)')
    expect(cell).toContain('border-s')
    expect(cell).toContain('@max-sm/list-panel:px-2.5')
  }
  expect(cells[1]).toContain('@md/list-panel:table-cell')
  expect(cells[4]).toContain('@md/list-panel:table-cell')
})

it('权限较多时保留可展开的完整权限列表', () => {
  const html = renderToStaticMarkup(
    <RolePermissions
      role={{
        id: 'role',
        name: '角色',
        status: 'active',
        grantable: true,
        removable: true,
        permissions: [
          'organization.members.read',
          'organization.roles.read',
          'organization.audit.read',
          'organization.invitations.create',
          'organization.members.roles.read',
          'organization.members.roles.write',
          'organization.files.download',
        ],
      }}
    />,
  )
  expect(html).toMatch(/<details\b(?![^>]*\bopen(?:=|\s|>))[^>]*>\s*<summary\b/)
  expect(html).toContain(m.keylo_permission_group_count({ count: 7 }))
  expect(html).toContain(m.keylo_role_permission_view())
  expect(html).toContain(m.keylo_permission_group_count({ count: 3 }))
  expect(html).toContain(m.keylo_perm_files_download())
})
