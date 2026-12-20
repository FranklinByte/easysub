import type { ChannelKey, NotifyConfig } from '../types'

/** 每个渠道表单的公共参数：当前草稿、已保存的值（密钥遮住用）、改动回调 */
export interface ChannelFormProps<K extends ChannelKey> {
  value: NotifyConfig[K]
  saved: NotifyConfig[K]
  onChange: (patch: Partial<NotifyConfig[K]>) => void
}
