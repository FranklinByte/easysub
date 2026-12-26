import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from './ui/Button'

interface Props { children: ReactNode; resetKey?: string }
interface State { error: Error | null }

/** 页面级错误边界：局部渲染出错时给出可恢复的提示，避免整页白屏 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null })
    }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mx-auto my-12 max-w-md border-t-[3px] border-late pt-5">
        <div className="flex items-center gap-2 text-[20px] font-bold text-fg">
          <AlertTriangle className="size-5 shrink-0 text-late" />
          页面渲染出了点问题
        </div>
        <p className="mt-2 text-[14px] text-muted">
          数据没有受到影响，可以重试一次或刷新页面。
        </p>
        {this.state.error.message && (
          <p className="mt-3 rounded-[var(--radius-ctl)] bg-surface-2 px-3 py-2 font-mono text-[12.5px] break-all text-soft">
            {this.state.error.message}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="primary" icon={<RotateCcw className="size-4" />} onClick={() => this.setState({ error: null })}>重试</Button>
          <Button variant="secondary" onClick={() => window.location.reload()}>刷新页面</Button>
        </div>
      </div>
    )
  }
}
