# 本 fork 与上游的差异

这是 [suyijun8182/easysub](https://github.com/suyijun8182/easysub)（MIT）的 fork，基于上游 `v2.1.4`（`main` 上 `810e57e`）。我们自己维护，不跟随上游升级；需要上游的修复时手动挑选合并。

版本号规则：`上游版本-local.N`，写在 `backend/app/routers/system.py` 的 `APP_VERSION`。

## 改动清单

| 版本 | 改动 |
|---|---|
| 2.1.4-local.1 | 前端整套用 React 重写（`frontend/`），深色仪表盘风格，只保留中文；上游的 Vue 前端已删除（需要对照时看上游仓库，或本仓库 `810e57e` 里的 `frontend/`）。去掉安卓客户端和离线同步（后端的同步接口保留未动）。后端只改了版本号。删除了上游的 GitHub Actions 发布流程（Docker Hub / Linux 安装包 / Release，我们不用）。新增 `scripts/dev-backend.py`、`scripts/dev-seed.py` 方便本地开发。 |
| 2.1.4-local.2 | **车队（合租）**：订阅可以挂多个车友（新表 `share_members`、`share_payments`），每个车友单独设金额、周期、下次缴费日；「已收款」记一笔收款并顺延缴费日，可撤销；每天按车友设置的天数（默认 3/1/0）和逾期第 1、3、7 天及之后每 7 天提醒主人去收（只提醒主人）。接口在 `backend/app/routers/shares.py`。订阅新增 `vendor`（商家）、`country`（国家/地区）、`subscribed_on`（订阅时间，手动填写，续费不改）。备份导出/恢复包含车友和收款记录（按订阅旧 id 挂回）。恢复了上游随镜像发布的 348 个商家图标（`frontend/public/preview-icons/`，local.1 漏拷）。前端新增「车队」页。 |
| 2.1.4-local.3 | **保号卡（eSIM / 实体卡）**：订阅新增 `phone_number`、`keep_action`（保号方式：充值/发短信/打电话/用流量/消费/其它，有值即为保号卡）、`keep_detail`、`keep_from`（延长从操作当天起算或从原截止日顺延）、`grace_days`（宽限期）、`balance` / `balance_on`（余额）；截止日、每次延长、每次费用沿用 `next_renewal_date`、`cycle × cycle_count`、`amount`。新表 `keep_logs` 记每次保号（日期、费用、截止日前后、余额），撤销最近一条会把截止日等字段改回去；保号卡从订阅页「续费」也会记一条。接口在 `backend/app/routers/keeps.py`。保号卡提醒用单独的文案和节奏：截止日前按卡片设置（默认 14/7/3/1/0 天），过期后在宽限期内第 1、3、7 天及之后每 7 天、以及宽限期最后一天提醒（没填宽限期按 30 天）。订阅创建和修改时可以手填 `last_renewed_at`（上次保号日）。备份导出/恢复包含保号字段和记录。前端新增「保号」页（手机底栏也有）。 |
| 2.1.4-local.4 | **按名称自动配图标**：新建订阅没选图标时按名称猜（`icon_library.icon_for_name`，前端表单 `guessIcon` 同规则实时预览）：服务库同名 → 名称里含服务名（5 个字符以上、按词边界）→ 关键词（Ultra/Gemini/谷歌 → 谷歌，GPT/OpenAI → OpenAI，Claude → Claude）。服务库新增「Google AI Ultra」（google.com，图标首次使用时由服务器下载缓存，没有随镜像打包）。 |
| 2.1.4-local.5 | **车队空位**：`share_members.vacant`——定好车费、还没人上车的车位。空位没有缴费日、不提醒、不能记收款、不算进在车人数和每月应收；车队卡片显示「还有 N 个空位，坐满后每月再多收 ¥X」。「有人上车」把空位填成车友（名字、联系方式、缴费日）。订阅接口多了 `vacant_count`。备份包含空位。 |
| 2.1.4-local.6 | **提醒重写**（`backend/app/services/reminders.py`）：每个用户每个渠道一天一条合并提醒；按阶段判断并用 `notification_log.event_key` 去重，重启、免打扰、发送失败都会补发（`reminder_runs` 记当天状态，每 5 分钟检查一次）；到期当天必提醒，手动续费的过期后第 1/3/7 天、之后每周继续提醒。**自动扣款的订阅到期自动顺延**并记账。**续费记录**：新表 `renewal_logs`，接口 `routers/renewals.py`，可撤销。**收支**：仪表盘和 `/api/reports/cashflow` 算上车费。**异地备份**：管理员可开启每天把加密整站备份发到自己的 Telegram（`users.offsite_backup`）；本地备份错过时间会补做。刷新登录遇到 502 或限流不再退出登录。删除有车友的用户不再报外键错误。**前端换成「时刻表」设计**：浅色和深色两套，顶栏导航，「今天」页把付款、收车费、保号排成一条时刻表，车位画成座位图。 |
| 2.1.4-local.7 | **部署后不再出现空白页**：首页 `Cache-Control: no-cache`，`/assets` 长期缓存；浏览器还拿着旧首页、来要已经不存在的旧脚本时，返回一小段脚本让页面自己刷新（30 秒内只刷一次）。 |
| 2.1.4-local.8 | **Telegram 提醒带按钮**（`backend/app/services/telegram_bot.py`）：标记已付 / 已收 / 已保号，一辆车可一次全收，点完变成「✓ … · 撤销」。用 getUpdates 长轮询接收，不需要公网回调；按钮数据带这一期的日期，重复点或网页先标记过都不会多记；只认自己的聊天，群组只认 Admin ID。网页按钮统一改成「标记已付 / 标记已收 / 标记已保号」，手机订阅列表里快到期和过期的也直接有按钮。界面默认深色，不再跟随系统，浅色和跟随系统可手动选。 |
| 2.1.4-local.9 | **各项目盈亏**：「账目」页按项目列出每月收、付、盈亏，合计和「每月剩下」一致（`/api/reports/projects`）。同一个「组合」（`bundles`）里的订阅合成一个项目；没有车友的订阅合成一行。组合里只有一辆车时，车队卡片也把组合里其它订阅（如拼车用的几台服务器）的成本算进去。车友或收款有改动后，「今天」和「账目」的数字立即刷新。 |
| 2.1.4-local.10 | **当天的汇率**：每天早上 8:40（北京时间）更新，原来凌晨 4 点拿到的是前一天的；`exchange_rates.updated_at` 改记汇率的发布时间，打开网页时超过一天才补拉，一小时最多一次。「今天」「订阅」「账目」标出外币按哪天的汇率折算。内置货币新增伊拉克第纳尔（IQD），以后新增的内置货币老数据库启动时也会补上。 |
| 2.1.4-local.11 | **NodeSeek 车友一键私信**：联系方式里写「NodeSeek 编号」，或直接粘贴对话、主页网址（存的时候自动换成编号），车队、今天、日历和到期当天及逾期的 Telegram 提醒里都变成私信链接，网页上点名字进对方主页。Telegram 消息不再带网址预览。 |
| 2.1.4-local.12 | **Telegram 车友一键私信**：联系方式里的「TG @用户名」（或单独的 @用户名）也变成私信链接（`https://t.me/用户名`，会唤起 Telegram），粘贴 t.me 链接自动换成用户名。`nodeseek.py` / `nodeseek.ts` 改名为 `contact_links.py` / `contact.ts`。 |
| 2.1.4-local.13 | **暖色主题**：站牌从钴蓝换成赭红，按钮和链接换成铜色，底色和文字都带暖调，座位图里正常的座位是皮椅棕（`--color-seat`）；应用图标同步换色。**只收款的项目**：`billing_type = "collect"`，自己不用付钱、只向车友收（如代付的上网费），金额固定为 0、没有续费日，不算买断；提醒里写「收 朋友上网费：某某 ¥120」，不叫车费；车队页「新建车队」里可以直接建。**复制催款话术**：车队和今天页每位车友多一个按钮，按快到期 / 今天 / 逾期生成一句话复制到剪贴板。账目页的 12 个月预测图改成自己画，去掉 recharts（账目页少 460 KB）。新增 `.github/workflows/test.yml`，推送后自动跑测试。 |
| 2.1.4-local.14 | **公网安全**：已有账号后默认关闭注册（`ALLOW_REGISTRATION=true` 可打开，第一个账号不受影响），登录页不再显示注册；接口文档默认关闭（`ENABLE_API_DOCS=true` 打开，本地开发脚本已打开）；去掉允许任何网站跨站调用接口的设置（需要时用 `CORS_ORIGINS`）；页面加内容安全策略（只运行自己的脚本、不许被别的网站嵌入）。 |
| 2.1.4-local.15 | **改名「小账房」**：界面、提醒、邮件、两步验证里显示的名字都换掉（后端 `APP_NAME`，前端 `lib/brand.ts`），应用图标换成「账」字；备份文件里的 `app` 标记、`X-EasySub-Signature` 请求头和仓库名不变，旧备份照样能恢复。**历史金额固定成当时的汇率**：`renewal_logs`、`share_payments`、`keep_logs` 新增 `base_amount`、`base_currency`，入库时自动折好（`services/exchange.py` 的 `before_flush`），收支图、已收合计和付款记录都用它；以前的记录升级时按当天汇率补一次。 |
| 2.1.4-local.16 | 去掉 local.13 加的「复制催款话术」（用户用不上）。 |
| 2.1.4-local.17 | **永久有效的号码**：保号方式多一个「永久有效」（`keep_action = "none"`），没有截止日、不提醒、不能标记保号；**自动扣费的号码**：`auto_renew` 对保号卡也生效，过了截止日自动记一次保号并顺延，提醒里不带按钮，撤销会关掉自动扣费；卡面显示运营商图标；只知道截止日、还没填方法的卡，卡面写「还没填怎么保号、每次延长多久」，不再显示默认的天数。 |

## 本地开发

见 [`frontend/README.md`](frontend/README.md)。

## 构建与部署

镜像用仓库根目录的 `Dockerfile` 构建（先构建前端，再放进 Python 后端镜像），和上游一样是单容器、数据在 `/app/data`：

```bash
docker build -t easysub-local:<版本号> .
```

部署时把 compose 里的 `image:` 换成自己构建的标签即可，环境变量与上游相同（`EASYSUB_DB=sqlite`、`JWT_SECRET`、`BACKUP_PASSWORD`、`REQUIRE_ADMIN_APPROVAL` 等，见上游 README）。服务器地址、域名和密钥不要写进这个公开仓库。
