import * as RDialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Button } from './Button'

export function Dialog({ open, onOpenChange, title, desc, children, footer, size = 'md', className, onEscapeKeyDown }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  desc?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  className?: string
  /** 按 Esc 时先调用；调用 e.preventDefault() 可以阻止关闭弹窗（例如先收起弹窗里的下拉建议） */
  onEscapeKeyDown?: (e: KeyboardEvent) => void
}) {
  const width = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size]
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <RDialog.Content
          onEscapeKeyDown={onEscapeKeyDown}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-line bg-surface shadow-[var(--shadow-pop)]',
            'sm:inset-x-4 sm:top-[6vh] sm:bottom-auto sm:max-h-[88dvh] sm:rounded-2xl data-[state=open]:animate-pop-in',
            width,
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <RDialog.Title className="text-base font-semibold text-fg">{title}</RDialog.Title>
              {desc ? <RDialog.Description className="mt-1 text-[13px] text-muted">{desc}</RDialog.Description> : <RDialog.Description className="sr-only">{title}</RDialog.Description>}
            </div>
            <RDialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label="关闭"><X className="size-4" /></Button>
            </RDialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  )
}

// ---------- 确认框：const confirm = useConfirm(); if (await confirm({...})) ... ----------
interface ConfirmOptions {
  title: ReactNode
  desc?: ReactNode
  confirmText?: string
  danger?: boolean
}
type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>
const ConfirmCtx = createContext<ConfirmFn | null>(null)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((v: boolean) => void) | null>(null)
  const confirm = useCallback<ConfirmFn>((o) => {
    setOpts(o)
    return new Promise<boolean>((resolve) => { resolver.current = resolve })
  }, [])
  const close = (v: boolean) => {
    resolver.current?.(v)
    resolver.current = null
    setOpts(null)
  }
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Dialog
        open={!!opts}
        onOpenChange={(o) => { if (!o) close(false) }}
        title={opts?.title}
        desc={opts?.desc}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => close(false)}>取消</Button>
            <Button variant={opts?.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>
              {opts?.confirmText || '确定'}
            </Button>
          </>
        }
      />
    </ConfirmCtx.Provider>
  )
}

export function useConfirm() {
  const fn = useContext(ConfirmCtx)
  if (!fn) throw new Error('useConfirm must be used inside ConfirmProvider')
  return fn
}
