# Enaga 视觉与动效设计规范（Design System）

> **文档状态**：定稿（与 [SPEC.md](./SPEC.md) 配套，融合精密仪器美学与高密度生产力交互，作为全仓 UI 与 CSS Token 唯一权威源）
> **适用范围**：macOS 桌面端 PWA · iOS（iPhone / iPad）PWA · Light（纯白/冷白）& Dark（极深黑 `#050608`）双舞台
> **核心理念**：**极净黑白舞台 · 雾霾蓝单焦点 · 节奏分层 · 物理阻尼 · 零塑料感**

---

## 1. 设计宪法与反「AI 塑料感」禁令（Design Constitution）

### 1.1 核心五条铁律
1. **单舞台 + 单焦点张力**：只使用极净黑白两种舞台（浅色纯白 `#FFFFFF`/冷白 `#F8F9FB`；深色极黑 `#050608` 基底），唯一主强调色系限定为 **冰蓝 → 钴蓝**；同一视口内只点亮一个视觉焦点（当前选中任务、进度弧末端或游标中心点）。
2. **真实物理参照物驱动**：从真实精密仪器（游标卡尺、机械表圈、光学透镜、调音台推子）提取刻度节奏与物理阻尼，并用现代扁平矢量与高 DPI 渲染表达质感，不做陈旧拟物贴图。
3. **靠节奏而非装饰分层**：重复元素（任务行、时间刻度、日期分组）通过线宽、明度对比、逢 5 加长加亮与两端渐隐建立层次；**不靠额外套卡片、加边框或堆徽章制造伪层次**。
4. **物理重量感与指数阻尼**：所有跟手拖拽、左滑、下拉与游标调节使用**帧率无关指数阻尼**（快甩不跳），状态切换使用**带微弱回弹的弹簧曲线**；严禁生硬线性跳变。
5. **动态/色块背景可读性兜底**：任何压在动态背景、进度光环或彩色操作底上的文字与数字读数，必须垫极淡对比度暗晕或微阴影兜底，**可读性永远高于装饰**。

### 1.2 显式禁止清单（AI 审查红线）
- **禁止** 紫蓝渐变、多巴胺高饱和撞色、彩虹色卡片墙；
- **禁止** 霓虹外发光（如高模糊半径发光 `box-shadow: 0 0 24px rgba(...)`）；
- **禁止** 全屏/大面积廉价 `backdrop-filter: blur(...)` 糊一层磨砂玻璃；
- **禁止** 任务列表外再套圆角卡片边框（坚持通栏发丝线高密度列表）；
- **禁止** 在业务组件（`src/features/`、`src/ui/`）中出现裸 Hex 色值、魔法毫秒数或用于状态过渡的 `linear` 曲线。

---

## 2. 极简双舞台色彩系统（Monochrome Stages + Ice-to-Cobalt Accent）

> 严格约束为纯白/冷白与极深黑两大单色舞台，深色模式针对 OLED 与暗光环境校验对比度，确保全文本满足 **WCAG AA（≥ 4.5:1，图形边框 ≥ 3:1）**。

### 2.1 舞台表面与层级（Light & Dark Stages）

| Token | 语义与层级 | Light Stage（纯白/冷白） | Dark Stage（`#050608` 基底） | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `--bg-sidebar` | 桌面左栏 / 导航抽屉 | `#F8F9FB` | `#050608` | 对齐定稿冷白 `#F8F9FB` 与深黑 `#050608` 舞台 |
| `--bg-canvas` | 中栏任务列表主画布 | `#FFFFFF` | `#0B0D12` | 纯净底层，衬托列表节奏 |
| `--bg-detail` | 桌面右栏详情面板 | `#FFFFFF` | `#11141B` | 依靠 `1px` 发丝线与轻微亮度阶区分 |
| `--bg-elevated` | 弹窗 / Sheet / Popover | `#FFFFFF` | `#171B24` | 浮层表面，搭配双层冷色透射影 |
| `--bg-hover` | 列表行 / 菜单悬停态 | `#F2F4F8` | `#151922` | 极克制灰度微抬 |
| `--bg-selected` | 当前选中任务 / 清单 | `rgba(71, 114, 250, 0.08)` | `rgba(91, 132, 255, 0.14)` | 唯一强调色轻染色 |
| `--bg-input` | 搜索框 / Quick Add 输入底 | `#F3F5F9` | `#141821` | 无多余强边框 |
| `--bg-skeleton` | 骨架屏呼吸块（仅 >150ms） | `#EAECEF` | `#171B24` | 低对比度呼吸，禁止闪烁 |
| `--bg-overlay` | Modal / Sheet 遮罩层 | `rgba(17, 19, 24, 0.28)` | `rgba(5, 6, 8, 0.72)` | 纯净压暗聚焦前景 |

### 2.2 唯一主强调色域：冰蓝 → 钴蓝（Ice Blue to Cobalt Blue）

| Token | 用途 | Light | Dark | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `--accent-cobalt` | 主按钮、主勾选、活跃焦点 | `#3F74B8` | `#689EE3` | 核心雾霾蓝（Scheme B 主色） |
| `--accent-cobalt-hover` | 悬浮态 | `#3363A1` | `#82B3F0` | 鼠标悬停微提亮/加深 |
| `--accent-cobalt-active` | 按压态 | `#29538A` | `#4A80C4` | 按压即时反馈 |
| `--accent-ice` | 游标中心亮点 / 进度弧末端 / 光学高光 | `#60A5FA` | `#93C5FD` | 柔雾冰蓝高光，点亮单屏唯一重心 |
| `--accent-subtle` | 选中浅底 / 日期高亮底 | `rgba(63, 116, 184, 0.09)` | `rgba(104, 158, 227, 0.15)` | 极轻透底 |
| `--accent-ring` | `:focus-visible` 键盘焦点环 | `rgba(63, 116, 184, 0.34)` | `rgba(147, 197, 253, 0.40)` | 无外溢发光，仅作清晰焦环 |
| `--accent-on-primary` | 主按钮内纯白文字/图标 | `#FFFFFF` | `#FFFFFF` | 高对比度纯白 |

### 2.3 文本与发丝分割线（Typography & Hairlines）

| Token | 用途 | Light | Dark |
| :--- | :--- | :--- | :--- |
| `--text-primary` | 任务标题、主标题、主读数 | `#111318` | `#F2F4F8` |
| `--text-secondary` | 备注、所属清单名、次要操作 | `#5B6270` | `#9AA2B1` |
| `--text-muted` | 占位符、角标、辅助刻度字 | `#8C93A1` | `#666E7E` |
| `--text-disabled` | 已完成任务（带删除线）、禁用态 | `#B9BFC9` | `#3E4452` |
| `--border-subtle` | 列表发丝线、三栏分隔线 | `#EAECEF` | `rgba(255, 255, 255, 0.07)` |
| `--border-default` | 输入框边界、浮层外框 | `#DFE3EA` | `rgba(255, 255, 255, 0.12)` |
| `--border-strong` | 悬浮拖拽手柄、激活边框 | `#C9D0DC` | `rgba(255, 255, 255, 0.20)` |

### 2.4 业务必需语义色（严格克制，只点不铺）

#### A. 四级优先级（仅作用于复选框描边/极微内底与详情徽标，禁止整行铺彩）
| 级别 | 语义 | `--priority-*`（Light / Dark） | `--priority-*-tint`（框内微底 Light / Dark） | `--priority-*-bg`（徽标/Chip 浅底 Light / Dark） |
| :---: | :--- | :--- | :--- | :--- |
| `3` | 高优先级 | `#E5484D` / `#F25F63` | `rgba(229, 72, 77, 0.08)` / `rgba(242, 95, 99, 0.14)` | `rgba(229, 72, 77, 0.10)` / `rgba(242, 95, 99, 0.18)` |
| `2` | 中优先级 | `#F59E0B` / `#FBBF24` | `rgba(245, 158, 11, 0.08)` / `rgba(251, 191, 36, 0.14)` | `rgba(245, 158, 11, 0.12)` / `rgba(251, 191, 36, 0.18)` |
| `1` | 低优先级 | `#3F74B8` / `#689EE3` | `rgba(63, 116, 184, 0.08)` / `rgba(104, 158, 227, 0.14)` | `rgba(63, 116, 184, 0.10)` / `rgba(104, 158, 227, 0.18)` |
| `0` | 无优先级 | `#9CA3AF` / `#64748B` | `transparent` / `transparent` | `#F2F4F8` / `rgba(255, 255, 255, 0.08)` |

#### B. 日期、同步与左滑语义色
| Token | 用途 | Light | Dark |
| :--- | :--- | :--- | :--- |
| `--date-overdue` | 已过期任务日期 | `#E5484D` | `#F25F63` |
| `--date-today` | 今天到期（回归主焦点） | `#3F74B8` | `#93C5FD` |
| `--date-future` | 未来日期 | `#5B6270` | `#9AA2B1` |
| `--status-success` | 同步完成 | `#16A34A` | `#4ADE80` |
| `--status-warning` | 离线待同步 N 条 | `#D97706` | `#FBBF24` |
| `--status-danger` | 同步失败 / 删除 / 冲突 | `#DC2626` | `#F87171` |
| `--swipe-reschedule` | iOS 左滑改期底色 | `#3F74B8` | `#689EE3` |
| `--swipe-delete` | iOS 左滑删除底色 | `#E5484D` | `#E5484D` |

#### C. 清单与标签克制色板（仅用于 `6px` 指示圆点或细文字，禁止大色块堆砌）
提供 10 组低噪克制预设色，默认清单为 `Mist Blue (#3F74B8)`：

| # | 名称 | Light / Dark 主色 | # | 名称 | Light / Dark 主色 |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | Mist Blue（雾霾蓝） | `#3F74B8` / `#689EE3` | 6 | Amber（琥珀） | `#D97706` / `#FBBF24` |
| 2 | Ice（冰蓝） | `#0EA5E9` / `#7CC4FF` | 7 | Coral（珊瑚红） | `#E5484D` / `#F25F63` |
| 3 | Teal（冷青） | `#0D9488` / `#2DD4BF` | 8 | Plum（冷紫灰） | `#7C3AED` / `#A78BFA` |
| 4 | Emerald（松绿） | `#16A34A` / `#4ADE80` | 9 | Graphite（石墨） | `#4B5563` / `#9CA3AF` |
| 5 | Indigo（靛蓝） | `#4F46E5` / `#818CF8` | 10 | Slate（银灰） | `#64748B` / `#94A3B8` |

> **NLP 解析芯片配色规则**：保持黑白画布纯净，日期/时间 Chip 使用 `--accent-subtle` + `--accent-cobalt`；`~清单` 与 `#标签` 默认使用极淡中性底（`--bg-hover`）+ 单色 `6px` 圆点标识，避免输入一行字出现五颜六色「多巴胺药丸」。

---

## 3. 精密仪器级排版与数字规范（Typography & Tabular Readouts）

### 3.1 字体栈
- **UI 正文**：`--font-sans: Inter, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif;`
- **精密读数与代码**：`--font-mono: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, Monaco, monospace;`

### 3.2 等宽对齐防抖动规则（强制）
所有会动态跳变或纵向列对齐的数字读数，必须同时应用：
```css
font-family: var(--font-mono);
font-variant-numeric: tabular-nums;
font-feature-settings: "tnum" 1;
```
**强制适用范围（6 类读数）**：
1. 左栏智能/自定义清单未完成数量角标；
2. 任务行截止时间（`15:00`）与逾期偏移（`-2d`）；
3. 子任务完成进度（`2/5`）；
4. 精密游标刻度尺实时读数（延后分钟/小时/日期偏移、V2 番茄 `25:00` 倒计时）；
5. 键盘快捷键徽章（`⌘K`）；
6. 设置页同步时间与修订版本号。

### 3.3 字号阶梯与紧凑密度
- **页面大标题**：`20px / 28px · 600`（字距 `-0.02em`）
- **详情面板标题**：`17px / 24px · 600`
- **任务标题**：Desktop `14px / 20px · 400`；iOS `15px / 21px · 400`
- **分组头 / 元信息**：`12px / 16px · 500`
- **微读数 / 刻度标签**：`11px / 14px · 500`（大号游标中心读数 `24px–28px · 600`）
- **行高与触控热区**：Desktop 单行 `40px`（双行 `54px`），单屏 14–18 条；iOS 单行 `48px`（双行 `56px`），单屏 9–11 条；复选框视觉 `18×18px`（圆角 `4px`），热区扩展至 `40×40px`（iOS `44×44px`）。

---

## 4. 材质、双层冷色阴影与可读性兜底（Materials & Elevation）

### 4.1 反对全屏糊磨砂，采用「光学内高光 + 双层影」
- **禁止**对弹窗、侧栏或底部 Tab 糊一层强 `backdrop-filter: blur(20px)` 制造廉价毛玻璃塑料感。
- 浮层（Popover / `⌘K` / Bottom Sheet / 拖拽浮起卡片）采用高不透明纯净表面 `--bg-elevated`，配合：
  1. **光学边缘内高光（Inner Rim Highlight）**：`inset 0 1px 0 rgba(255, 255, 255, 0.7)`（Light）或 `inset 0 1px 0 rgba(255, 255, 255, 0.08)`（Dark，模拟真实玻璃切割面反光）；
  2. **双层阴影（Dual-Layer Shadow）**：
     - **Layer 1 中性环境影**：给出准确 Z 轴物理高度；
     - **Layer 2 极淡冷色透射影**：贴近物面的微弱冰蓝/钴蓝透射（绝非大范围霓虹发光）。

```css
/* Light Stage 双层影 */
--shadow-elevated:
  0 8px 24px -4px rgba(17, 19, 24, 0.08),
  0 4px 12px -2px rgba(71, 114, 250, 0.07),
  0 0 0 1px var(--border-subtle);

/* Dark Stage 双层影 + 极细光学顶边 */
--shadow-elevated-dark:
  0 14px 36px -6px rgba(0, 0, 0, 0.65),
  0 4px 16px -4px rgba(124, 196, 255, 0.06),
  0 0 0 1px var(--border-default),
  inset 0 1px 0 rgba(255, 255, 255, 0.07);
```

### 4.2 压在动态/彩色背景上的文字兜底
任何直接压在进度环、高光斑或左滑高亮底色上的文字与图标，统一叠加极淡暗晕兜底：
```css
.text-over-motion {
  text-shadow: 0 1px 6px rgba(5, 6, 8, 0.42);
}
```
若用于大字号读数（如 V2 番茄计时器中心读数叠加微光波纹），则在文字底层加一层不感知的径向暗晕垫片：
```css
background: radial-gradient(circle, rgba(5, 6, 8, 0.48) 0%, transparent 70%);
```

### 4.3 严格 Z-Index 层级
`Base Canvas (0)` → `Sticky 分组头 (10)` → `侧栏/底栏 (20)` → `iOS FAB (30)` → `Popover/Menu (40)` → `Drawer/Bottom Sheet (50)` → `Modal / ⌘K (60)` → `Toast / Undo (70)`。

---

## 5. 节奏分层与精密刻度组件规范（Rhythm & Vernier Scrubber）

1. **通栏节奏列表**：任务列表不使用圆角卡片套卡片；行与行之间使用 `1px` `--border-subtle`（左侧缩进对齐任务标题起始位置，留白复选框区形成天然视觉引导线）。
2. **逢 5 加长加亮 + 两端渐隐（Vernier Scrubber 精密游标）**：
   - 应用于 **快速推迟/提醒时间选择刻度尺（MVP 详情/改期）** 与 **V2 番茄时长/日历时间轴刻度**：
   - **视觉节奏**：常规刻度线宽 `1px`、高 `8px`、不透明度 `0.26`；**每第 5 个主刻度** 高 `15px`、不透明度 `0.82` 并带等宽微标签；
   - **两端渐隐**：容器两侧强制应用水平渐变遮罩 `mask-image: linear-gradient(to right, transparent 0%, #000 18%, #000 82%, transparent 100%)`，视线自然收拢至中央；
   - **唯一焦点**：仅中央对齐刻度点亮 `--accent-ice` 微光圆点与 `--accent-cobalt` 指示针，上方展示 `tabular-nums` 等宽实时读数；
   - **性能要求**：密集刻度优先使用 **高 DPI Canvas 2D（`devicePixelRatio` 适配）** 绘制静态/滑动纹理，避免上百个 DOM 节点造成重绘抖动。

---

## 6. 物理感 UI 动效与指数阻尼规范（Motion & Physics Spec）

### 6.1 动效铁律与三层混合驱动体系
- **三层动效协同架构**：
  1. **轻量 `motion`（`motion/react` `LazyMotion` + `domMax`/`domAnimation` + `<MotionConfig reducedMotion="user">`）**：负责共享元素 `layoutId` 滑翔（Icon Rail / 侧栏激活指示块）、挂载/卸载 `AnimatePresence`（Toast、NLP 解析芯片、右栏详情内容无闪烁切换、视图切换）与列表 `layout` FLIP 排序补间；弹簧预设统一收口于 `src/ui/motion/presets.ts`（`SPRING_SNAPPY`、`SPRING_CHECK`、`SPRING_GENTLE`）。
  2. **CSS `@keyframes` + Radix `data-[state=open/closed]`（`src/styles/motion.css`）**：负责 `shadcn/ui` `Dialog` / `Popover` / `Select` / `DropdownMenu` / `Tooltip` / `⌘K` 进出场、新建任务落点冰蓝脉冲、同步图标旋转与 5s 呼吸环。
  3. **轻量 `PointerEvent + requestAnimationFrame + damp()`**：保留用于 60/120Hz 高频跟手手势（`SwipeableTaskRow`、`BottomSheet` 下拉、`VernierScrubber` 游标、日历边缘缩放）。
- **仅动画合成层属性**：严格限定 `transform`、`opacity`、SVG `stroke-dashoffset`（以及折叠容器专用 `grid-template-rows: 0fr -> 1fr`）；禁止动画 `width`、`height`、`top`、`left`、`margin`。
- **禁止交互态使用 `linear`**：状态切换禁止使用 `linear` 缓动（仅持续旋转的同步图标除外）。

### 6.2 帧率无关指数阻尼公式（用于跟手手势与游标）
所有指针跟随（iOS 左滑任务行、Bottom Sheet 下拉关闭、游标刻度尺拖动、桌面悬浮光学跟随）必须经过指数阻尼滤波，保证 **60Hz 与 120Hz ProMotion 屏幕手感完全一致，快甩不跳、松手平滑归位**：

```ts
/**
 * 帧率无关指数阻尼（Exponential Damping）
 * @param current 当前渲染值
 * @param target  目标值
 * @param dt      帧间隔（秒，建议 clamp 至 <= 0.05）
 * @param lambda  阻尼刚度系数（推荐：左滑/Sheet 22，游标尺 16，空闲归位 10）
 */
export function damp(current: number, target: number, dt: number, lambda = 18): number {
  return current + (target - current) * (1 - Math.exp(-lambda * Math.min(dt, 0.05)));
}
```

### 6.3 标准时长与弹簧曲线 Token

| Token | 值 | 适用场景 |
| :--- | :--- | :--- |
| `--dur-instant` | `80ms` | 按下瞬时缩放、Hover 切换、键盘上下移焦点 |
| `--dur-fast` | `150ms` | Popover / `⌘K` 面板、NLP 芯片、复选框触发 |
| `--dur-normal` | `220ms` | 侧栏折叠、右栏内容微过渡、分组折叠、手势回弹 |
| `--dur-sheet` | `280ms` | iOS Bottom Sheet 与抽屉进出 |
| `--dur-idle` | `5000ms` | 待机/专注态 5 秒无缝呼吸循环（V2 番茄光环） |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | 面板移位、折叠、手势吸附（快启稳停） |
| `--ease-enter` | `cubic-bezier(0.16, 1, 0.3, 1)` | Sheet / Modal / Toast 入场（极速减速落位） |
| `--ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` | 元素退出、已完成行收起 |
| `--ease-spring` | `cubic-bezier(0.34, 1.38, 0.64, 1)` | **克制微回弹弹簧曲线**：用于打勾、NLP 芯片、FAB 弹起 |

### 6.4 12 项核心交互微交互参数

| # | 交互场景 | 物理参数与视觉编排 |
| :-: | :--- | :--- |
| **1** | **任务勾选完成** | **0–160ms**：复选框 `scale(1 -> 0.88 -> 1.05 -> 1)`（`--ease-spring`），内部填充对应优先级色，SVG 对勾 `stroke-dashoffset: 16 -> 0`（`140ms`），标题变 `--text-disabled` + 删除线。<br>**160–460ms**：`300ms` 防误触确认停顿（再次点击可即时撤销）。<br>**460–660ms**：任务行 `opacity: 1 -> 0` + `grid-template-rows: 1fr -> 0fr`（`200ms --ease-exit`）收起，左下角弹出 `4s` 可撤销 Toast（重复任务则在原位更新下次日期并闪现微提示）。 |
| **2** | **任务新建入场** | 新任务插行 `translateY(-6px) -> 0` + `opacity: 0 -> 1`（`180ms --ease-enter`），叠一层 `360ms` `--accent-subtle` 脉冲淡出，连续按 `Enter` 绝不阻塞输入。 |
| **3** | **NLP 解析芯片** | 识别出的日期/`#tag`/`!优先级` Chip：`scale(0.92) -> 1` + `opacity: 0 -> 1`（`140ms --ease-spring`）；点 `×` 取消识别时 `100ms --ease-exit` 淡出并保留原字面文本。 |
| **4** | **桌面三栏折叠与详情切换** | 左栏折叠 `220ms --ease-standard`。右栏打开状态下切换任务时，**外框与分割线保持静止**，仅内部表单内容执行 `120ms` `opacity: 0.65 -> 1` 过渡，零闪烁。 |
| **5** | **iOS Bottom Sheet** | 遮罩 `220ms` 淡入；面板 `translateY(100%) -> 0`（`280ms --ease-enter`）。顶部手柄区支持指数阻尼跟手下拉，松手 `dy > 80px` 或 `vy > 0.5px/ms` 顺滑关闭，否则 `220ms` 弹回；Quick Add 监听 `visualViewport.height` 动态贴合软键盘顶部。 |
| **6** | **iOS 防边缘冲突左滑** | 仅当 `touchStart.clientX ∈ [24px, innerWidth - 24px]` 才激活；`dx > 12px && |dx| > 1.5*|dy|` 锁定横向。使用 `damp(..., lambda=22)` 跟手露出右侧 `144px` 操作区（「改期」`72px` +「删除」`72px`），超过 `144px` 施加 `0.3` 阻尼；松手 `dx < -56px` 吸附展开，否则回弹归零。 |
| **7** | **精密游标刻度尺（时间/时长）** | 拖动采用 `damp(..., lambda=16)` 物理阻尼，快甩不跳格；靠近每第 5 个主刻度时施加轻量磁力吸附偏移；松手后平滑滑入最近整数刻度并归位。 |
| **8** | **拖拽排序（`@dnd-kit`）** | Desktop 即时拾取；iOS 长按 `250ms` 浮起，`scale(1.015)` + 双层冷色透射影（`--shadow-elevated`），其余任务行 `180ms --ease-standard` 平滑让位。 |
| **9** | **分组与文件夹折叠** | 箭头 `rotate(0deg -> 90deg)`（`160ms --ease-standard`），子区使用 `grid-template-rows: 0fr -> 1fr`（`200ms --ease-standard`）。 |
| **10** | **`⌘K` 与 Popover** | `opacity: 0 -> 1` + `scale(0.97 -> 1)` + `translateY(-4px -> 0)`（`160ms --ease-enter`），配双层冷色透射影与光学内高光描边。 |
| **11** | **同步指示与 V2 5s 循环** | 同步中旋转图标（`1200ms linear infinite`），完成后切为绿色对勾微弹（`160ms --ease-spring`）停留 `1500ms` 淡出。V2 番茄专注态支持 `5000ms` 无缝呼吸微循环，交互打断后平滑相位回归。 |
| **12** | **本地零等待骨架规约** | 本地 Dexie 查询（`<5ms`）**严禁显示 Spinner**；仅异步读取历史归档超过 `150ms` 时展示低对比度 `--bg-skeleton` 呼吸块（`1400ms ease-in-out infinite`）。 |

---

## 7. 可直接落盘 CSS 基准（`src/styles/tokens.css`）

```css
:root {
  color-scheme: light;

  /* Typography */
  --font-sans: Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Hiragino Sans GB', system-ui, sans-serif;
  --font-mono: 'SF Mono', 'JetBrains Mono', ui-monospace, Menlo, Monaco, monospace;

  /* Brand & Single Focus Accent (Misty Blue) */
  --accent-cobalt: #3f74b8;
  --accent-cobalt-hover: #3363a1;
  --accent-cobalt-active: #29538a;
  --accent-ice: #60a5fa;
  --accent-subtle: rgba(63, 116, 184, 0.09);
  --accent-ring: rgba(63, 116, 184, 0.34);
  --accent-on-primary: #ffffff;

  /* Light Stage (#FFFFFF / #F8F9FB) */
  --bg-sidebar: #f8f9fb;
  --bg-canvas: #ffffff;
  --bg-detail: #ffffff;
  --bg-elevated: #ffffff;
  --bg-hover: #f2f4f8;
  --bg-selected: rgba(63, 116, 184, 0.08);
  --bg-input: #f3f5f9;
  --bg-skeleton: #eaecef;
  --bg-overlay: rgba(17, 19, 24, 0.28);

  /* Text & Hairlines */
  --text-primary: #111318;
  --text-secondary: #5b6270;
  --text-muted: #8c93a1;
  --text-disabled: #b9bfc9;
  --border-subtle: #eaecef;
  --border-default: #dfe3ea;
  --border-strong: #c9d0dc;

  /* Functional Priorities */
  --priority-high: #e5484d;
  --priority-high-tint: rgba(229, 72, 77, 0.08);
  --priority-high-bg: rgba(229, 72, 77, 0.1);
  --priority-medium: #f59e0b;
  --priority-medium-tint: rgba(245, 158, 11, 0.08);
  --priority-medium-bg: rgba(245, 158, 11, 0.12);
  --priority-low: #3f74b8;
  --priority-low-tint: rgba(63, 116, 184, 0.08);
  --priority-low-bg: rgba(63, 116, 184, 0.1);
  --priority-none: #9ca3af;
  --priority-none-tint: transparent;
  --priority-none-bg: #f2f4f8;

  /* Dates & Sync */
  --date-overdue: #e5484d;
  --date-today: #3f74b8;
  --date-future: #5b6270;
  --status-success: #16a34a;
  --status-warning: #d97706;
  --status-danger: #dc2626;
  --swipe-reschedule: #3f74b8;
  --swipe-delete: #e5484d;

  /* Dual-Layer Elevation */
  --shadow-elevated:
    0 8px 24px -4px rgba(17, 19, 24, 0.08),
    0 4px 12px -2px rgba(63, 116, 184, 0.07),
    0 0 0 1px var(--border-subtle);

  /* Radii */
  --radius-xs: 4px;
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-sheet: 16px;
  --radius-pill: 9999px;

  /* Motion */
  --dur-instant: 80ms;
  --dur-fast: 150ms;
  --dur-normal: 220ms;
  --dur-sheet: 280ms;
  --dur-idle: 5000ms;

  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
  --ease-enter: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-exit: cubic-bezier(0.4, 0, 1, 1);
  --ease-spring: cubic-bezier(0.34, 1.38, 0.64, 1);
}

[data-theme='dark'] {
  color-scheme: dark;

  --accent-cobalt: #689ee3;
  --accent-cobalt-hover: #82b3f0;
  --accent-cobalt-active: #4a80c4;
  --accent-ice: #93c5fd;
  --accent-subtle: rgba(104, 158, 227, 0.15);
  --accent-ring: rgba(147, 197, 253, 0.4);

  /* Dark Stage (#050608 Obsidian Base) */
  --bg-sidebar: #050608;
  --bg-canvas: #0b0d12;
  --bg-detail: #11141b;
  --bg-elevated: #171b24;
  --bg-hover: #151922;
  --bg-selected: rgba(104, 158, 227, 0.14);
  --bg-input: #141821;
  --bg-skeleton: #171b24;
  --bg-overlay: rgba(5, 6, 8, 0.72);

  --text-primary: #f2f4f8;
  --text-secondary: #9aa2b1;
  --text-muted: #666e7e;
  --text-disabled: #3e4452;
  --border-subtle: rgba(255, 255, 255, 0.07);
  --border-default: rgba(255, 255, 255, 0.12);
  --border-strong: rgba(255, 255, 255, 0.2);

  --priority-high: #f25f63;
  --priority-high-tint: rgba(242, 95, 99, 0.14);
  --priority-high-bg: rgba(242, 95, 99, 0.18);
  --priority-medium: #fbbf24;
  --priority-medium-tint: rgba(251, 191, 36, 0.14);
  --priority-medium-bg: rgba(251, 191, 36, 0.18);
  --priority-low: #5b84ff;
  --priority-low-tint: rgba(91, 132, 255, 0.14);
  --priority-low-bg: rgba(91, 132, 255, 0.18);
  --priority-none: #64748b;
  --priority-none-tint: transparent;
  --priority-none-bg: rgba(255, 255, 255, 0.08);

  --date-overdue: #f25f63;
  --date-today: #7cc4ff;
  --date-future: #9aa2b1;
  --status-success: #4ade80;
  --status-warning: #fbbf24;
  --status-danger: #f87171;
  --swipe-reschedule: #5b84ff;
  --swipe-delete: #e5484d;

  --shadow-elevated:
    0 14px 36px -6px rgba(0, 0, 0, 0.65),
    0 4px 16px -4px rgba(124, 196, 255, 0.06),
    0 0 0 1px var(--border-default),
    inset 0 1px 0 rgba(255, 255, 255, 0.07);
}

.tabular-readout {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum' 1;
}

:focus-visible {
  outline: 2px solid var(--accent-cobalt);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

---

## 8. 设计师级定稿验收流程（Draft → Critique → Finalize）

借鉴 Dinggao「一次调一个变量」的定稿方法，M4 / M5 开发与验收阶段每个核心界面（三栏列表、Quick Add + NLP、详情面板/游标、iOS Bottom Sheet + 左滑）必须通过以下四段式挑刺检查：

1. **去塑料感检查**：
   - [ ] 界面中是否存在任何紫蓝渐变、霓虹外发光、或大面积糊化 `backdrop-filter`？
   - [ ] 组件代码中是否存在硬编码十六进制色值？
2. **单舞台与节奏检查**：
   - [ ] 浅色舞台是否为纯净 `#FFFFFF` / `#F8F9FB`、深色舞台是否为 `#050608` 基底，且同一屏幕只有单一冰蓝/钴蓝焦点？
   - [ ] 角标、时间、倒计时、子任务进度是否全部启用 `.tabular-readout`，跳变时无 1px 左右晃动？
   - [ ] 刻度与列表层级是否依靠线宽、明度与逢 5 节奏，而非套多层圆角卡片？
3. **物理手感与无障碍检查**：
   - [ ] 快速连续 `Enter` 建任务或连按 `Space` 完成任务，动效是否零阻塞？
   - [ ] iOS 实机/触控模拟中，快速左滑与下拉 Sheet 是否经过 `damp()` 阻尼平滑、快甩不跳？最左 `24px` 边缘滑动是否绝不误触？
   - [ ] 开启系统「减弱动态效果（`prefers-reduced-motion`）」后是否干净降级，且所有控件保留清晰 `:focus-visible`？
4. **工程模块化与代码体量检查**：
   - [ ] 所有 UI 组件与样式文件（含 `tokens.css` 及各类视图样式）是否严格遵守 `<= 500` 行/文件与 `<= 100` 行/函数门禁？
   - [ ] 复杂视图（如三栏壳 `DesktopThreePane`、`SwipeableTaskRow`、精密游标 `VernierScrubber`）是否已按职责拆分为专注的子组件与自定义 Hooks（将手势阻尼、刻度计算、状态与渲染解耦）？
