# 前端（React 重写版）

本 fork 的前端用 React 19 + TypeScript + Vite + Tailwind CSS 4 重写，替换了上游的 Vue 前端（需要对照旧实现时看上游仓库）。后端（`../backend/`）不改，所有功能都通过 `/api` 接口实现，接口文档在后端的 `/docs`。

## 开发

```bash
# 1. 后端（另开终端，先在 backend/ 建 .venv 并 pip install -r requirements.txt）
backend/.venv/Scripts/python scripts/dev-backend.py        # 监听 127.0.0.1:8842，数据在 backend/data/
backend/.venv/Scripts/python scripts/dev-seed.py           # 建测试账号 dev 并灌入示例订阅（账号密码见脚本）
# 2. 前端
cd frontend && npm install && npm run dev                  # http://localhost:5180，/api 转发到 8842
npm run typecheck && npm test                              # 类型检查 + 单元测试
npm run build                                              # 产物在 dist/，Dockerfile 会把它放进后端镜像
```

## 约定

- **设计：车站时刻表。** 暖色调（用户嫌蓝色冷，不要用冷色）：米白纸面 / 暖炭黑底，顶栏和页头是赭红木站牌（`.sign`，里面的颜色变量会自动换成深色底上看得清的一套），按钮和链接是铜色，座位图里正常的座位是皮椅棕（`bg-seat`），黄色 `now` 只标「今天 / 现在」。付 = 黑、收 = 绿、保 = 蓝。**默认深色**（用户习惯护眼的暗色，做界面和截图检查都以深色为准），浅色可手动选，由 `src/lib/theme.ts` 写 `<html data-theme>`。
- **只有中文。** 文案直接写中文，不做 i18n。系统预置的分类/付款方式名是「流媒体 / Streaming」这种双语格式，显示时一律用 `displayName()` 只取中文部分。
- **颜色只用设计变量**（`src/styles/index.css`，浅色在 `@theme`，深色在 `[data-theme="dark"]`，新增颜色两边都要写）：`bg-surface`、`bg-surface-2/3`、`border-line`、`text-fg / soft / muted / faint`、`text-accent`，状态色 `ok / soon / late / info`（各有 `-soft` 底色）。页面里不要写死色值。
- **状态语义固定**：`late` 已过期、`soon` 7 天内续费、`ok` 正常、`paused` 停用、`lifetime` 买断。用 `subStatus()` 判断，用 `<StatusBadge>` 显示。
- **通用组件**在 `src/components/ui/`：`Button`、`Card / CardHeader / StatCard`、`Input / Textarea / Field / NativeSelect`、`Switch / SwitchRow`、`Dialog`、`useConfirm()`、`Badge / StatusBadge / Tabs / Tip / Menu / PageHeader / EmptyState / Skeleton`。订阅图标用 `SubIcon`，续费用 `RenewDialog`。提示用 `sonner` 的 `toast`。
- **取数据**用 TanStack Query。共用查询在 `src/api/hooks.ts`（订阅、分类、付款方式、货币、套餐、仪表盘、当前用户）；页面专属的接口直接 `useQuery({ queryKey: [...], queryFn: () => api.get(...) })`。改了订阅之后调用 `useInvalidateSubscriptionData()`。
- **接口调用**用 `src/api/client.ts` 的 `api.get/post/put/patch/del` 和 `download()`（带令牌下载文件）。错误是 `ApiError`，`err.message` 已经是可读的中文。
- **格式化**用 `src/lib/format.ts`：`money()`、`cycleLabel()`、`cycleSuffix()`、`daysText()`、`shortDate()`、`dateTime()`、`monthlyAmount()`；日期计算用 `src/lib/billing.ts`（和后端一致，月末日期不漂移）。日期一律是 `YYYY-MM-DD` 字符串。
- **图表**：部分占整体用排序横条（一个颜色，`bg-accent`），比例对上限用进度条；不用饼图、环形图，不用双 Y 轴。多系列分类色按顺序取 `--color-series-1…8`，不要循环或自造颜色；有 2 个以上系列要有图例；悬停要有提示（`Tip` 或图表自带 tooltip）；数字和文字用文字色，不用系列色。
- **布局**：页面顶部用 `PageHeader`（撑满屏宽的站牌，说明写成一句话总结，不要再堆统计卡）；分区靠粗线和留白，`Card` 只用在真正独立的面板。数字、日期、金额加 `num`。最小字号 13px。手机宽度（375px）下不能横向滚动，检查时拿元素右边缘和 375 比，别用 `innerWidth`（会被溢出内容撑大）；表格在窄屏改成卡片或可横向滚动的容器。
