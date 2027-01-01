import { m } from '@/paraglide/messages.js'

/** 预设参数显示名称随语言变化，未知键保留服务端提供的技术键。 */
export function parameterLabel(key: string) {
  switch (key) {
    case 'workbench.welcome_message':
      return m.keylo_parameter_welcome_message()
    case 'workbench.announcement_limit':
      return m.keylo_parameter_announcement_limit()
    case 'workbench.show_activity':
      return m.keylo_parameter_show_activity()
    default:
      return key
  }
}
