import './real-mfa-invitations'

import { test } from '@playwright/test'

import { installAndSignIn } from './real-installation-mfa-flow'

function required(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`缺少 ${name}`)
  }
  return value
}

test('real installation and MFA login', async ({ page }) => {
  test.skip(process.env.KEYLO_E2E_MFA_INSTALLATION !== '1', '需要独立的全新 MFA 安装环境')
  test.setTimeout(120_000)
  try {
    await installAndSignIn(page, {
      credential: required('KEYLO_E2E_INSTALLATION_CREDENTIAL'),
      username: required('KEYLO_E2E_USERNAME'),
      password: required('KEYLO_E2E_PASSWORD'),
      organization: process.env.KEYLO_E2E_ORGANIZATION,
    })
  } catch {
    throw new Error('真实安装与验证器登录流程失败')
  }
})
