import { useId } from 'react'
import { Field, Input, NativeSelect } from '@/components/ui/Field'
import { FormGrid, UrlListEditor } from '../fields'
import type { ChannelFormProps } from './shared'

const LEVELS = [
  { value: 'active', label: '默认（active）' },
  { value: 'timeSensitive', label: '时效性通知（timeSensitive）' },
  { value: 'passive', label: '静默，不亮屏（passive）' },
  { value: 'critical', label: '重要警告，忽略静音（critical）' },
]

export function BarkForm({ value, onChange }: ChannelFormProps<'bark'>) {
  const id = useId()
  return (
    <div className="flex flex-col gap-4">
      <UrlListEditor
        label="推送地址"
        urls={value.urls}
        onChange={(urls) => onChange({ urls })}
        placeholder="https://api.day.app/你的Key"
        emptyText="还没有推送地址，点这里添加"
        hint="打开 Bark App 复制首页上的推送地址；自建服务端就填你的服务器地址。每台设备一个地址，可以添加多个。"
      />
      <FormGrid>
        <Field label="分组（可选）" htmlFor={`${id}-group`} hint="通知在 Bark 里按分组归类">
          <Input id={`${id}-group`} value={value.group} placeholder="EasySub" onChange={(e) => onChange({ group: e.target.value })} />
        </Field>
        <Field label="通知级别" htmlFor={`${id}-level`}>
          <NativeSelect id={`${id}-level`} value={value.level} onChange={(e) => onChange({ level: e.target.value })}>
            {LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            {!LEVELS.some((l) => l.value === value.level) && value.level && <option value={value.level}>{value.level}</option>}
          </NativeSelect>
        </Field>
      </FormGrid>
      <Field label="图标（可选）" htmlFor={`${id}-icon`} hint="通知上显示的图标地址，需要 iOS 15 以上">
        <Input id={`${id}-icon`} value={value.icon} placeholder="https://…/icon.png" spellCheck={false} className="font-mono text-[14px]" onChange={(e) => onChange({ icon: e.target.value })} />
      </Field>
    </div>
  )
}
