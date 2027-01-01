import { AuthFrame } from '@/features/auth/auth-frame'
import { type ComponentProps } from 'react'

import { ConsoleSourceFooter } from './source-links'

/** Keylo 公开页面在卡片外显示源码与许可。 */
export function KeyloAuthFrame(props: Omit<ComponentProps<typeof AuthFrame>, 'footer'>) {
  return <AuthFrame {...props} footer={<ConsoleSourceFooter />} />
}
