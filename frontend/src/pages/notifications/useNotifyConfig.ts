// 通知渠道配置：加载、草稿、按渠道保存、测试。
//
// 后端 PUT /api/notifications/config 会用提交内容整体替换全部渠道，所以「保存某个渠道」时提交的是
// 「已保存的整份配置 + 这个渠道的草稿」：其它渠道原样带回（包括明文密钥），不会被清空，
// 其它渠道还没保存的草稿也继续留在页面上。加载失败时不允许保存，避免用默认值覆盖掉已有配置。
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { qk } from '@/api/hooks'
import { CHANNELS } from './channels'
import { buildSavePayload, cloneConfig, normalizeConfig, sameValue, type ChannelKey, type NotifyConfig } from './types'

export const NOTIFY_CONFIG_KEY = ['notifications', 'config'] as const

export function useNotifyConfig() {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: NOTIFY_CONFIG_KEY,
    queryFn: async () => normalizeConfig((await api.get<{ config: unknown }>('/api/notifications/config')).config),
    // 每次进入页面都重新读取；之后由本 hook 自己维护，不让后台刷新冲掉正在编辑的草稿
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  const [saved, setSaved] = useState<NotifyConfig | null>(null)
  const [draft, setDraft] = useState<NotifyConfig | null>(null)
  const savedRef = useRef<NotifyConfig | null>(null)
  if (q.data && !saved) {
    savedRef.current = q.data
    setSaved(q.data)
    setDraft(cloneConfig(q.data))
  }

  const [saving, setSaving] = useState<ChannelKey | null>(null)
  const [testing, setTesting] = useState<ChannelKey | null>(null)

  const update = useCallback(<K extends ChannelKey>(ch: K, patch: Partial<NotifyConfig[K]>) => {
    setDraft((d) => (d ? { ...d, [ch]: { ...d[ch], ...patch } } : d))
  }, [])

  const reset = useCallback((ch: ChannelKey) => {
    const s = savedRef.current
    if (!s) return
    setDraft((d) => (d ? { ...d, [ch]: cloneConfig(s[ch]) } : d))
  }, [])

  const isDirty = useCallback(
    (ch: ChannelKey) => !!draft && !!saved && !sameValue(draft[ch], saved[ch]),
    [draft, saved],
  )

  /** 保存一个渠道。成功返回 true；失败已提示错误。 */
  const saveChannel = useCallback(async (ch: ChannelKey, value: NotifyConfig[ChannelKey], opts: { quiet?: boolean } = {}) => {
    const base = savedRef.current
    if (!base) return false
    setSaving(ch)
    try {
      const payload = buildSavePayload(base, ch, value)
      const res = await api.put<{ ok: boolean; config: unknown }>('/api/notifications/config', { config: payload })
      const next = normalizeConfig(res.config)
      savedRef.current = next
      setSaved(next)
      setDraft((d) => (d ? { ...d, [ch]: cloneConfig(next[ch]) } : d))
      qc.setQueryData(NOTIFY_CONFIG_KEY, next)
      // Telegram 配置会同步写到用户的 telegram_* 字段
      if (ch === 'telegram') qc.invalidateQueries({ queryKey: qk.me })
      if (!opts.quiet) toast.success(`${CHANNELS[ch].name} 配置已保存`)
      return true
    } catch (e) {
      toast.error((e as Error).message || '保存失败')
      return false
    } finally {
      setSaving(null)
    }
  }, [qc])

  /** 用当前草稿（未保存也可以）发一条测试通知 */
  const testChannel = useCallback(async (ch: ChannelKey, value: NotifyConfig[ChannelKey]) => {
    setTesting(ch)
    try {
      await api.post('/api/notifications/test', { channel: ch, config: value })
      return true
    } catch (e) {
      toast.error((e as Error).message || '测试发送失败')
      return false
    } finally {
      setTesting(null)
    }
  }, [])

  return {
    loading: q.isLoading,
    error: q.isError ? (q.error as Error) : null,
    refetch: q.refetch,
    saved,
    draft,
    update,
    reset,
    isDirty,
    saveChannel,
    testChannel,
    saving,
    testing,
  }
}

export type NotifyConfigApi = ReturnType<typeof useNotifyConfig>
