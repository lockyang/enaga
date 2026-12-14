# 发布验收清单（Release Checklist）

> **配套规范**：[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)（第 8 节定稿四段式检查表） · [SPEC.md](./SPEC.md)（第 4.4 节 macOS & iOS 真机验收清单）

---

## 一、DESIGN_SYSTEM.md 第 8 节定稿四段式检查表（代码与自动化审计）

以下检查项已通过只读源码检索、静态门禁脚本及 Playwright E2E 自动化验证并附实测证据。

### 1. 去塑料感检查

- [x] **界面中是否存在任何紫蓝渐变、霓虹外发光、或大面积糊化 `backdrop-filter`？**
  - **核验命令**：`grep -rnE 'backdrop-filter|backdrop-blur|linear-gradient|box-shadow.*0 0 2' src/` 与 `grep -rnE 'radial-gradient|conic-gradient' src/`
  - **实测证据**：全仓 `backdrop-filter`、`backdrop-blur` 与高模糊半径霓虹外发光（`0 0 24px` 类）均为 **0 处**；`linear-gradient` 仅出现在 `src/ui/primitives/VernierScrubber.tsx:413,415`（游标刻度容器两侧 `maskImage` 黑白透明遮罩渐变 `linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)`），`src/features/v2/` 内为 **0 处**；`radial-gradient` 仅 1 处位于 `src/features/v2/pomodoro/pomodoro.css:25`（`.pomodoro-readout-backing` 深色极低对比度文字衬底 `radial-gradient(circle, rgba(5, 6, 8, 0.48) 0%, transparent 70%)`），无任何紫蓝渐变或色彩渐变装饰。所有浮层与抽屉统一使用 `var(--bg-elevated)` + `var(--shadow-elevated)` 双层冷色透射影（`MobileShell.tsx`、`DesktopThreePane.tsx`、`BottomSheet.tsx`、`ToastHost.tsx`、`DueDatePopover.tsx`、`RepeatPicker.tsx`、`SearchModal.tsx`、`SettingsModal.tsx`、`HabitDialog.tsx`）。
- [x] **组件代码中是否存在硬编码十六进制色值？**
  - **核验命令**：`grep -rnE '#[0-9a-fA-F]{3,8}' src/` 与 `grep -rnE '#[0-9a-fA-F]{3,8}' src/features/ src/ui/`
  - **实测证据**：`src/features/`（含 `src/features/v2/` 全量 28 个源码与样式文件）业务组件中硬编码十六进制色值为 **0 处**；`src/ui/` 仅 `src/ui/palette.ts:10-19` 定义 10 组预设色板；全 `src/` 其余十六进制色值仅存在于唯一 Token 定义文件 `src/styles/tokens.css` 与数据层默认清单/标签/习惯色兜底 `src/db/repositories.ts:268,317`、`src/db/v2Repository.ts:189`（`'#3F74B8'`）。

### 2. 单舞台与节奏检查

- [x] **浅色舞台是否为纯净 `#FFFFFF` / `#F8F9FB`、深色舞台是否为 `#050608` 基底，且同一屏幕只有单一冰蓝/钴蓝焦点？**
  - **实测证据**：`src/styles/tokens.css` 明确锁定 Light Stage（`--bg-sidebar: #f8f9fb`、`--bg-canvas: #ffffff`）与 Dark Stage（`--bg-sidebar: #050608`、`--bg-canvas: #0b0d12`、`--bg-detail: #11141b`、`--bg-elevated: #171b24`），唯一主强调色域为 `--accent-cobalt`（`#3f74b8` / `#689ee3`）与 `--accent-ice`（`#60a5fa` / `#93c5fd`）。V2 习惯热力图（`HabitHeatmap.tsx`）采用单色舞台 + 冰蓝至钴蓝 5 阶语义变量（`var(--bg-input)`、`var(--accent-subtle)`、`var(--accent-cobalt)`、`var(--accent-ice)`），零多巴胺彩虹块；番茄专注环（`PomodoroRing.tsx`）使用单一 `--accent-ice` 焦点指示器。`tests/e2e/smoke.spec.ts` 在 Desktop 与 iOS 双视口实测切换深色模式后 `body` 计算背景色为 `rgb(11, 13, 18)`（`#0b0d12`）。
- [x] **角标、时间、倒计时、子任务进度是否全部启用 `.tabular-readout`，跳变时无 1px 左右晃动？**
  - **核验命令**：`grep -rnE 'tabular-readout|tabular-nums' src/` 与 `grep -rnE 'tabular-readout|tabular-nums' src/features/v2/`
  - **实测证据**：`src/styles/tokens.css:145-149` 定义 `.tabular-readout`（`font-family: var(--font-mono); font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;`），全仓共 **73 处**命中（含 `src/features/v2/` **32 处**，覆盖四象限角标/窗口/到期时间、日历月周日单元格/3h 刻度/时间块/未排期计数、番茄专注倒计时读数/今日与本周专注统计/历史时长、习惯打卡连续天数/完成率/热力图日期与统计，以及全部 V1 视图读数）。`tests/e2e/ios-gestures.spec.ts` 实测页面所有 `.tabular-readout` 元素的 `getComputedStyle(el).fontVariantNumeric` 均包含 `tabular-nums`。
- [x] **刻度与列表层级是否依靠线宽、明度与逢 5 节奏，而非套多层圆角卡片？**
  - **实测证据**：`src/features/tasks/TaskRow.tsx` 与 `src/features/v2/habits/HabitRow.tsx` 采用通栏 `1px` `border-b` / `divide-y` `var(--border-subtle)` 发丝线列表布局；`src/features/v2/calendar/TimelinePrimitives.tsx` 与 `src/features/v2/eisenhower/EisenhowerView.tsx` 使用单层发丝线网格与逢 3 小时主/次刻度（`hour % 3 === 0` 加长加亮）；`src/ui/primitives/VernierScrubber.tsx` 使用高 DPI Canvas 2D 绘制常规刻度与逢 5 主刻度（`majorInterval` 加长加亮），并应用于番茄专注时长拨盘（`PomodoroView.tsx`）。

### 3. 物理手感与无障碍检查

- [x] **快速连续 `Enter` 建任务或连按 `Space` 完成任务，动效是否零阻塞？**
  - **实测证据**：`src/features/tasks/QuickAddBar.tsx` 与 `QuickAddSheet.tsx` 在提交后立即重置输入状态并异步写入 Dexie，不阻塞下一次 `Enter`；`src/features/tasks/TaskRow.tsx` 通过 `useThreeStageCompletion` 管理三段式勾选确认与 `ToastHost.tsx` 4 秒可撤销提示。
- [x] **iOS 实机/触控模拟中，快速左滑与下拉 Sheet 是否经过 `damp()` 阻尼平滑、快甩不跳？最左 `24px` 边缘滑动是否绝不误触？**
  - **核验命令**：`grep -rn 'damp(' src/` 与 `pnpm test:e2e tests/e2e/ios-gestures.spec.ts`
  - **实测证据**：`src/core/damp.ts:5` 实现 `dt` clamp 至 `<= 0.05s` 的帧率无关指数阻尼函数，并统一应用于 `SwipeableTaskRow.tsx:94`（`SWIPE_LAMBDA = 22`）、`BottomSheet.tsx:108`（`SHEET_DAMP_LAMBDA = 22`）、`VernierScrubber.tsx:211`（`VERNIER_LAMBDA = 16`）与 V2 日历时间块底边拖拽缩放 `src/features/v2/calendar/calendarDurations.ts:90`。`SwipeableTaskRow.tsx:18,61-64` 强制校验 `EDGE_GUARD_PX = 24`（仅 `clientX ∈ [24px, innerWidth - 24px]` 启动横滑）。`tests/e2e/ios-gestures.spec.ts` 在 `393×852` iOS 视口实测：V2 底栏四视图切换（`mobile-tab-calendar`、`mobile-tab-pomodoro`、`mobile-tab-habits`、`mobile-tab-today`）及顶栏弹窗（`mobile-search-btn` -> `search-modal`、`mobile-settings-btn` -> `settings-modal`）均零横向溢出；从 `x = 10 -> 120` 与 `x = 15 -> 2` 拖拽均不弹出 `[data-testid="swipe-actions"]`，从中心区 `x = 280 -> 120`（12 步）左滑正常展开操作区并完成删除进入垃圾桶。
- [x] **开启系统「减弱动态效果（`prefers-reduced-motion`）」后是否干净降级，且所有控件保留清晰 `:focus-visible`？**
  - **核验命令**：`grep -rnE ':focus-visible|prefers-reduced-motion' src/` 与 `pnpm test:e2e tests/e2e/ios-gestures.spec.ts`
  - **实测证据**：`src/styles/tokens.css:151-165` 全局定义 `:focus-visible { outline: 2px solid var(--accent-cobalt); outline-offset: 2px; }` 及 `@media (prefers-reduced-motion: reduce)` 将所有元素与伪元素的 `animation-duration` / `transition-duration` 强制收口为 `0.01ms !important`。`tests/e2e/ios-gestures.spec.ts` 在 `page.emulateMedia({ reducedMotion: 'reduce' })` 下实测 `mobile-fab`、`mobile-tab-today`、`theme-toggle` 与 `quick-add-sheet` 的 `transitionDuration` 和 `animationDuration` 均解析为 `<= 0.01s`（`0.00001s`），且无控制台或页面报错。额外核验 `grep -rnE 'linear' src/` 仅命中 `VernierScrubber.tsx:413,415` 遮罩渐变及 `SidebarSyncPill.tsx:22,96`、`SyncSettingsPanel.tsx:129` 的旋转同步图标（`spin 1200ms linear infinite`，符合规范 §6.1 例外条款）。

### 4. 工程模块化、代码体量与 V2 全量门禁检查

- [x] **所有 UI 组件与样式文件（含 `tokens.css` 与 V2 全量模块）是否严格遵守 `<= 500` 行/文件与 `<= 100` 行/函数门禁？**
  - **核验命令**：`pnpm format:check`、`pnpm lint`、`pnpm check:size`、`pnpm typecheck`、`pnpm test:unit`、`pnpm build`、`pnpm worker:check`
  - **实测证据**：
    - `pnpm format:check`（`oxfmt --check .`）：138 个文件全部通过；
    - `pnpm lint`（`oxlint -c oxlint.json --deny-warnings`）：128 个文件 0 警告 0 错误通过；
    - `pnpm check:size`（`node scripts/check-size.mjs`）：全量校验 `src/` 与 `worker/` 共 **106 个文件**全部通过（单文件 `<= 500` 行、单函数 `<= 100` 行）；
    - `pnpm typecheck`（`tsgo --noEmit`）零错误通过；
    - `pnpm test:unit`（`vitest run`）：14 个测试文件、**104/104** 用例全部通过（含 `eisenhower.test.ts` 6 项、`calendar.test.ts` 6 项、`pomodoro.test.ts` 5 项、`habits.test.ts` 11 项）；
    - `pnpm build`（`vite build`）：1803 模块打包成功，PWA precache 13 entries（827.08 KiB）；
    - `pnpm worker:check`（`wrangler deploy --dry-run`）：13 个静态资源 + Worker 校验通过（17.80 KiB / gzip 4.60 KiB）；
    - 关键壳与 V2 文件实测行数：`tokens.css` 165 行、`DesktopThreePane.tsx` 161 行、`MobileShell.tsx` 283 行、`eisenhowerLogic.ts` 163 行、`QuadrantCard.tsx` 250 行、`EisenhowerView.tsx` 380 行、`calendarLogic.ts` 222 行、`calendarDurations.ts` 182 行、`CalendarView.tsx` 331 行、`TimelinePrimitives.tsx` 399 行、`pomodoroLogic.ts` 85 行、`usePomodoroTimer.ts` 266 行、`PomodoroView.tsx` 415 行、`habitLogic.ts` 285 行、`HabitDialog.tsx` 313 行、`HabitRow.tsx` 326 行、`HabitHeatmap.tsx` 346 行、`HabitsView.tsx` 217 行。
- [x] **复杂视图（含 V2 四象限、日历、番茄专注与习惯打卡）是否已按职责拆分为专注的子组件与自定义 Hooks？**
  - **实测证据**：`DesktopThreePane.tsx` 委派 `SidebarContent`、V1 `TaskListView` 与 V2 四视图；`EisenhowerView` 拆分为 `eisenhowerLogic.ts` 与 `QuadrantCard.tsx`；`CalendarView` 拆分为 `calendarLogic.ts`、`calendarDurations.ts`、`CalendarHeader.tsx`、`MonthGrid.tsx`、`WeekTimeline.tsx`、`DayTimeline.tsx`、`TimelinePrimitives.tsx`、`CalendarTaskChip.tsx` 与 `UnscheduledDrawer.tsx`；`PomodoroView` 拆分为 `pomodoroLogic.ts`、`whiteNoise.ts`、`usePomodoroTimer.ts`、`PomodoroRing.tsx` 与 `PomodoroStats.tsx`；`HabitsView` 拆分为 `habitLogic.ts`、`habitIcons.tsx`、`habitDialogPickers.tsx`、`HabitDialog.tsx`、`HabitRow.tsx` 与 `HabitHeatmap.tsx`。
- [x] **V2 核心交互与 V1/V2 双端离线同步 Playwright E2E 验证**
  - **核验命令**：`pnpm test:e2e tests/e2e/ios-gestures.spec.ts tests/e2e/v2-views.spec.ts`
  - **实测证据**：4/4 通过（4 skipped）：`ios-gestures.spec.ts` 验证 V2 iOS 底栏四视图与顶栏搜索/设置弹窗零溢出、FAB 新建、24px 边缘保护、中区左滑删除与减弱动态效果；`v2-views.spec.ts` 验证桌面端四象限拖拽跨重载持久化、日历月/周/日切换与未排期拖拽排期、番茄专注绑定任务完成保存统计、习惯创建打卡连续天数与热力图联动，以及预先写入 V1 `历史一期任务` 的 `MockDriveStore` 下 Desktop 离线番茄 + iPhone 离线习惯打卡在恢复联网后双端 IndexedDB 与 UI 零丢失收敛。
  - **全量 `pnpm test:e2e` 备注**：全量 20 项中 12 passed、7 skipped、1 failed——`tests/e2e/offline-sync.spec.ts` 仍保留一期旧定位符 `mobile-tab-lists`（`MobileShell` 现已演进为 V2 四底栏 + 顶栏 `sidebar-toggle` 抽屉），需在后续同步更新该一期用例。

### 5. Desktop UI/UE 打磨与组件规范升级（`shadcn/ui` + `LazyMotion` + Desktop Icon Rail）

- [x] **原生 `<select>` 全面迁移至 `shadcn/ui` (`@radix-ui/react-select`)**
  - **核验命令**：`grep -rn "<select" src/`
  - **实测证据**：**0 处**残留原生 `<select`；清单编辑（`ListDialog`）、任务详情优先级与清单选择（`TaskDetailControls`）、任务列表排序（`TaskListHeader`）及番茄关联任务（`PomodoroView`）已统一使用 `src/components/ui/select.tsx`，并配套 `CalendarMini` 日期选择器（`DueDatePopover`）。
- [x] **零硬编码色值 / 零模糊 / 零霓虹发光红线复核**
  - **核验命令**：`grep -rnE 'backdrop-filter|backdrop-blur|linear-gradient|box-shadow.*0 0 2' src/` 与 `grep -rnE '#[0-9a-fA-F]{3,8}' src/components/ src/features/ src/ui/`
  - **实测证据**：`backdrop-filter`、`backdrop-blur` 与高半径发光阴影均为 **0 处**；`linear-gradient` 仅保留 `VernierScrubber.tsx:413,415` 黑白透明度遮罩；`src/components/` 与 `src/features/` 硬编码十六进制色值为 **0 处**（`src/ui/` 仅 `src/ui/palette.ts:10-19` 预设色板）。
- [x] **`LazyMotion` 严格模式与 Desktop 布局/E2E 全量门禁**
  - **核验命令**：`pnpm check:size`、`pnpm test:unit`、`pnpm test:e2e`、`pnpm verify`
  - **实测证据**：
    - `AppMotionProvider.tsx` 启用 `<LazyMotion features={domMax} strict>` 与 `<MotionConfig reducedMotion="user">`；
    - `pnpm check:size`：全仓 **125 个文件**通过单文件 `<= 500` 行与单函数 `<= 100` 行门禁；
    - `pnpm test:unit`（`vitest run`）：14 个测试文件、**104/104** 用例通过；
    - `pnpm test:e2e`（`playwright test`）：全量 24 项中 **15 passed、9 skipped（跨端 project 隔离跳过）、0 failed**（含新增 `tests/e2e/desktop-ui-polish.spec.ts`：验证 52px `DesktopIconRail`、桌面端唯一 `theme-toggle`、V2 单焦点自动收起 230px 清单栏、右侧详情栏空态与拖拽调宽 `localStorage` 持久化、收起/展开、`shadcn/ui` Select + `CalendarMini` 与 `prefers-reduced-motion: reduce` 零报错）。

---

## 二、SPEC.md 第 4.4 节 macOS & iOS 真机验收清单（人工发布签收）

> 以下条目需在完成线上 Cloudflare Workers 部署后，于真实 **macOS** 与 **iPhone（iOS Safari）** 设备上逐项手动验证并签收。

### 前置部署准备（Cloudflare Workers & Google Cloud Console）

- [ ] **Cloudflare Worker Secrets 注入与生产部署**
  1. 确认 `wrangler.jsonc` 配置完整（`name: "enaga"`、`main: "worker/index.ts"`、`assets.directory: "./dist"`、`run_worker_first: ["/api/*"]`）。
  2. 生成 32 字节 Base64 Cookie 加密密钥：
     ```bash
     openssl rand -base64 32
     ```
  3. 通过 Wrangler CLI 注入运行时 Secrets（对应 `worker/types.ts` 中的 `Env`，严禁写入仓库配置文件）：
     ```bash
     pnpm exec wrangler secret put GOOGLE_CLIENT_ID
     pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
     pnpm exec wrangler secret put COOKIE_ENCRYPTION_KEY
     # 可选：若需固定 OAuth 回调地址（默认自动使用当前同域 ${origin}/api/auth/callback）
     pnpm exec wrangler secret put GOOGLE_OAUTH_REDIRECT_URI
     ```
  4. 构建静态资源并发布 Worker：
     ```bash
     pnpm build && pnpm exec wrangler deploy
     ```

- [ ] **Google Cloud Console OAuth Consent Screen 与凭据核验**
  1. 在 Google Cloud Console **APIs & Services -> Enabled APIs** 确认已启用 **Google Drive API**。
  2. 在 **OAuth consent screen** 核验授权范围（Scope）仅含最小权限（与 `worker/authHandlers.ts` 中 `OAUTH_SCOPE` 一致）：
     - `https://www.googleapis.com/auth/drive.file`
     - `openid`、`email`、`profile`
  3. **确认发布状态已切换为 `In Production`**：点击 **Publish App**（若停留在 `Testing`，Google 会在 **7 天后**强制使 Refresh Token 过期；个人自用场景无需提交 Google 公开审核，首次授权点击“高级 -> 继续前往”即可长期保持 Refresh Token 有效）。
  4. 在 **Credentials -> OAuth 2.0 Client IDs（Web application）** 确认 **Authorized redirect URIs** 已精确配置 `https://<your-worker-domain>/api/auth/callback`。

### 真机功能与体感签收项

- [ ] **macOS 独立 PWA 安装验收**
  1. 使用 Chrome / Edge / Safari 访问部署域名，执行「安装应用 / 添加到程序坞」。
  2. 从程序坞独立窗口启动，核验图标与窗口标题正常、无浏览器地址栏与标签页栏。
  3. 测试键盘流（`Q` 新建任务、`⌘K` 全局搜索、`↑/↓` 切换、`Space` 完成、`1/2/3/0` 优先级、`T/M` 改期、`Backspace` 软删除）及浅色/深色舞台切换。

- [ ] **iOS Safari「添加到主屏幕」独立模式验收**
  1. 在 iPhone Safari 打开部署域名，点击底部分享图标 -> **「添加到主屏幕」**，确认应用名称与图标显示正确。
  2. 从 iPhone 主屏幕图标冷启动，核验以 `display: standalone` 全屏运行（无 Safari 地址栏与底部工具栏）。
  3. 切换「任务 / 日历 / 番茄 / 习惯」四个底部 Tab，并通过顶栏按钮打开左侧导航抽屉、全局搜索与设置弹窗，核验顶部刘海/灵动岛（`safe-area-inset-top`）、底部 Home Indicator（`safe-area-inset-bottom`）无遮挡或白边，且无任何横向滚动溢出。

- [ ] **V2 核心效率视图真机验收（四象限 / 日历 / 番茄专注 / 习惯打卡）**
  1. 在「四象限」将任务跨象限拖拽并刷新页面，核验优先级与到期日变更持久化。
  2. 在「日历」切换月/周/日视图，将未排期任务拖入时段格并拖拽底部边缘调整时长，核验阻尼手感与落盘。
  3. 在「番茄专注」通过游标设定时长、绑定任务并开启白噪音，完成专注后核验今日/本周统计更新（切后台 15 分钟再切回仍按真实时间戳校准）。
  4. 在「习惯打卡」创建习惯、完成今日打卡与备注，核验连续天数递增且月度/年度热力图按冰蓝-钴蓝阶梯同步刷新。

- [ ] **iOS 软键盘贴合与防边缘冲突手势验收**
  1. 点击右下角悬浮 `+`（FAB）呼出 Quick Add Sheet，输入 `购买咖啡 明天 3pm #生活 !高`。
  2. 核验软键盘弹起后，`visualViewport` 自动将 Quick Add Sheet 贴合至键盘顶部，NLP 解析芯片与发送按钮全程可见且不被键盘遮挡。
  3. 在任务列表屏幕最左边缘（`< 24px`）向右滑动触发 iOS Safari 返回/导航手势，确认**绝不误触**列表行横向滑动；在列表中间安全区（`>= 24px`）左滑，核验阻尼跟手展开「今天 / 删除」操作区并可顺滑回弹或软删除。

- [ ] **真实 Google OAuth 与 >65 分钟静默续期验收**
  1. 在设置页「云同步」点击登录个人 Google 账号，完成 OAuth 授权后回到应用，核验设置页显示当前账号邮箱且状态为已同步。
  2. 打开 Google Drive 网盘，确认根目录已创建 `Enaga/state-active.json`。
  3. **静置超过 65 分钟**（跨过 Google `access_token` 60 分钟有效期）后，在 iPhone 与 Mac 端再次新增或编辑任务并触发同步，核验应用自动通过同域 `POST /api/auth/refresh` 完成静默续期，**无需重新弹窗登录**即可同步成功。

- [ ] **双端飞行模式并发编辑与重连收敛验收**
  1. 确认 Mac 与 iPhone 均已登录同一 Google 账号且完成初始同步。
  2. Mac 与 iPhone 同时开启**飞行模式**进入离线状态：
     - Mac 端：将任务 X 标为完成，并为另一任务添加子任务；
     - iPhone 端：离线修改任务 X 的备注与优先级，并新建一条带重复规则与标签的任务 Y。
  3. 关闭双端飞行模式恢复联网，点击「立即同步」或等待自动同步触发，核验 **10 秒内**双端任务数量、任务 X 状态/备注/优先级/子任务、任务 Y 属性完全收敛一致，零数据丢失。
  4. 检查 Google Drive `Enaga/backups/` 目录下已生成当日只读快照 `backup-YYYY-MM-DD.json`。
