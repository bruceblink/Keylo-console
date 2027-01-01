import { defineConfig, devices } from '@playwright/test'

import { realViewport } from './keylo-e2e/real-viewport'

const real = process.env.KEYLO_E2E_REAL === '1'
const preview = !real && process.env.KEYLO_E2E_STATIC_PREVIEW === '1'
const baseURL = real
  ? (process.env.KEYLO_E2E_BASE_URL ?? 'http://localhost:5173')
  : preview
    ? 'http://127.0.0.1:4173'
    : 'http://localhost:5173'

const testSpki = real ? process.env.KEYLO_E2E_TLS_SPKI : undefined
if (testSpki && (!/^[A-Za-z0-9+/]{43}=$/.test(testSpki) || !baseURL.startsWith('https://'))) {
  throw new Error('测试证书公钥摘要必须为 SHA-256 Base64，且测试地址必须使用 HTTPS')
}

if (real) {
  const url = new URL(baseURL)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw new Error('真实浏览器测试只允许无凭据的本机同源地址')
  }
  // Playwright 1.66 的失败页面快照可能包含验证码输入。
  process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1'
}

export default defineConfig({
  testDir: './keylo-e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: 'list',
  preserveOutput: real ? 'never' : 'failures-only',
  use: {
    headless: true,
    ...(real
      ? { browserName: 'chromium' as const, viewport: realViewport }
      : devices['Desktop Chrome']),
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || testSpki
      ? {
          launchOptions: {
            ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
              ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
              : {}),
            args: [
              ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? ['--no-sandbox'] : []),
              ...(testSpki ? [`--ignore-certificate-errors-spki-list=${testSpki}`] : []),
            ],
          },
        }
      : {}),
    baseURL,
    serviceWorkers: 'block',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    { name: real ? 'real' : 'contract', testIgnore: real ? 'contract.e2e.ts' : 'real.e2e.ts' },
  ],
  ...(real
    ? {}
    : {
        webServer: {
          command: preview
            ? 'vp preview --mode keylo-ci-preview --host 127.0.0.1 --port 4173 --strictPort'
            : 'vp dev --bypass-lock --port 5173 --strictPort',
          url: baseURL,
          reuseExistingServer: !preview,
          timeout: 60_000,
        },
      }),
})
