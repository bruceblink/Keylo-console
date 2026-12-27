import './styles/index.css'

import { DirectionProvider } from '@/context/direction-provider'
import { FontProvider } from '@/context/font-provider'
import { ThemeProvider } from '@/context/theme-provider'
import { KeyloApp } from '@/keylo/app'
import { consumePublicEntry } from '@/keylo/public-entry'
import { PublicRoot } from '@/keylo/public-page'
import { StepUpDialog } from '@/keylo/step-up'
import { keyloQueries } from '@/keylo/store'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

const root = document.getElementById('root')
if (!root) {
  throw new Error('缺少页面容器。')
}

// 先清除公共交接片段，再启动页面和任何网络请求。
const publicEntry = consumePublicEntry(window.location, window.history)

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={keyloQueries}>
      <ThemeProvider>
        <FontProvider>
          <DirectionProvider>
            {publicEntry ? (
              <PublicRoot initial={publicEntry} />
            ) : (
              <>
                <KeyloApp />
                <StepUpDialog />
              </>
            )}
          </DirectionProvider>
        </FontProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
)

// 入口状态由页面显示；静态加载层不应遮住错误或重试按钮。
document.getElementById('app-loading')?.remove()
