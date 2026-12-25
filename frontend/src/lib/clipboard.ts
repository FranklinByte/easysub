// 复制到剪贴板：自托管常见 http 局域网访问，navigator.clipboard 不可用时退回 execCommand
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* 退回下面的方式 */ }
  try {
    // 放进当前对话框里，避免被对话框的焦点锁定抢走选区
    const host = (document.activeElement?.closest('[role="dialog"]') as HTMLElement | null) || document.body
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '0'
    ta.style.opacity = '0'
    host.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}
