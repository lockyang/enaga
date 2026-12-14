import {
  Bell,
  CalendarDays,
  CheckCircle2,
  ClipboardPaste,
  Cloud,
  Flame,
  LayoutGrid,
  Smartphone,
  Sparkles,
  Timer,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import type { SettingsTabId } from '../../state/appStore';
import {
  DESKTOP_SHORTCUTS,
  MOBILE_GESTURES,
  NLP_SYNTAX_GROUPS,
  QUICK_TRY_EXAMPLES,
} from './onboardingContent';

const V2_OVERVIEW_ITEMS = [
  {
    id: 'calendar',
    title: '日历视图',
    desc: '月/周/日时间轴，拖入未排期任务与缩放时长',
    icon: CalendarDays,
  },
  {
    id: 'eisenhower',
    title: '四象限',
    desc: '重要 × 紧急自动归类，跨象限拖拽改属性',
    icon: LayoutGrid,
  },
  { id: 'pomodoro', title: '番茄专注', desc: '25/5 倒计时与正计时、环境白噪音与统计', icon: Timer },
  {
    id: 'habits',
    title: '习惯打卡',
    desc: '每日一键打卡、连续天数（Streak）与热力图',
    icon: Flame,
  },
] as const;

export function QuickstartTabContent({
  onTryExample,
}: {
  readonly onTryExample: (input: string) => void;
}) {
  return (
    <div className="space-y-5">
      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">三步上手核心工作流</h3>
        <ol className="mt-2.5 space-y-2 text-[12px] text-[var(--text-secondary)]">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-cobalt)]" />
            <span>
              <strong className="font-medium text-[var(--text-primary)]">快速记录：</strong>
              输入任务时直接写上时间、标签与优先级，点击实时解析标签可取消某项识别。
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-cobalt)]" />
            <span>
              <strong className="font-medium text-[var(--text-primary)]">整理与拆解：</strong>
              选中任务可在右侧/底部面板添加子任务、Markdown 备注、重复规则与提醒。
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-cobalt)]" />
            <span>
              <strong className="font-medium text-[var(--text-primary)]">
                离线优先 + 云同步：
              </strong>
              所有修改 5ms 内落盘本地 IndexedDB，连接 Google Drive 后在多端间自动合并同步。
            </span>
          </li>
        </ol>
      </section>

      <section>
        <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" />
          <span>点击下方示例填入快速添加栏</span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {QUICK_TRY_EXAMPLES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onTryExample(item.input)}
              className="flex flex-col items-start rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left transition-colors hover:border-[var(--accent-cobalt)] hover:bg-[var(--bg-hover)]"
            >
              <span className="text-[12px] font-medium text-[var(--text-primary)]">
                {item.label}
              </span>
              <span className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                {item.description}
              </span>
              <span className="mt-1 w-full truncate font-mono text-[11px] text-[var(--accent-cobalt)]">
                {item.input}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-[12px] font-medium text-[var(--text-secondary)]">
          四大扩展效率视图
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {V2_OVERVIEW_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-[var(--text-primary)]">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{item.desc}</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function SmartInputTabContent({
  onTryExample,
  onOpenSettingsTab,
}: {
  readonly onTryExample: (input: string) => void;
  readonly onOpenSettingsTab: (tab: SettingsTabId) => void;
}) {
  return (
    <div className="space-y-4">
      {NLP_SYNTAX_GROUPS.map((group) => (
        <section
          key={group.id}
          className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
        >
          <h3 className="mb-2.5 text-[12px] font-semibold text-[var(--text-primary)]">
            {group.title}
          </h3>
          <div className="divide-y divide-[var(--border-subtle)]">
            {group.items.map((item) => (
              <div
                key={item.token}
                className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[12px] font-medium text-[var(--accent-cobalt)]">
                    {item.token}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">{item.hint}</div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onTryExample(item.example)}
                  className="h-7 shrink-0 font-mono text-[11px]"
                >
                  试用：{item.example}
                </Button>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
              <ClipboardPaste className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
              <span>剪贴板智能日程识别 &amp; 下午阈值</span>
            </div>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              复制聊天里的日程文本（如「周五下午3点开会」或「周一 3. 周二
              6.30」）回到应用，或点击输入框旁的剪贴板图标即可自动拆条；可在设置中调整纯数字时间（如
              3 点）的自动归午阈值。
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenSettingsTab('appearance')}
            className="h-7 shrink-0 text-[12px]"
          >
            前往外观与输入设置
          </Button>
        </div>
      </section>
    </div>
  );
}

export function ShortcutsGesturesTabContent() {
  return (
    <div className="space-y-5">
      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <h3 className="mb-2.5 text-[13px] font-semibold text-[var(--text-primary)]">
          桌面端快捷键
        </h3>
        <div className="divide-y divide-[var(--border-subtle)]">
          {DESKTOP_SHORTCUTS.map((item) => (
            <div
              key={item.action}
              className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-[var(--text-primary)]">
                  {item.action}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">{item.scope}</div>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {item.keys.map((keyLabel) => (
                  <kbd
                    key={keyLabel}
                    className="tabular-readout rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
                  >
                    {keyLabel}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <h3 className="mb-2.5 text-[13px] font-semibold text-[var(--text-primary)]">
          移动端 / iOS 单手手势
        </h3>
        <div className="space-y-2.5">
          {MOBILE_GESTURES.map((gesture) => (
            <div
              key={gesture.title}
              className="border-b border-[var(--border-subtle)] pb-2 last:border-b-0 last:pb-0"
            >
              <div className="text-[12px] font-medium text-[var(--text-primary)]">
                {gesture.title}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {gesture.detail}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function SyncPwaTabContent({
  onOpenSettingsTab,
}: {
  readonly onOpenSettingsTab: (tab: SettingsTabId) => void;
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
              <Cloud className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
              <span>Google Drive 个人云主存储</span>
            </div>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              数据 100% 存储在你自己的 Google Drive
              专属文件夹（Enaga/），仅申请最小权限（drive.file），支持字段级冲突合并、近 7
              天滚动快照与备注冲突恢复箱。
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="guide-open-sync-settings"
            onClick={() => onOpenSettingsTab('sync')}
            className="h-7 shrink-0 text-[12px]"
          >
            前往配置 Google Drive
          </Button>
        </div>
      </section>

      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
              <Bell className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
              <span>提醒与 Web Push 通知</span>
            </div>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              支持单任务相对提醒（提前 0 / 5 / 15 / 60 分钟）、全局默认提醒与勿扰时段；配合已安装的
              PWA 可接收离线/后台到期推送。
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="guide-open-push-settings"
            onClick={() => onOpenSettingsTab('notifications')}
            className="h-7 shrink-0 text-[12px]"
          >
            前往配置推送提醒
          </Button>
        </div>
      </section>

      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
          <Smartphone className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
          <span>安装为独立桌面 / iOS 应用（PWA）</span>
        </div>
        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2.5">
            <div className="text-[12px] font-medium text-[var(--text-primary)]">macOS 桌面端</div>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              在 Chrome / Edge 点击地址栏右侧「安装」图标，或在 Safari 选择「文件 →
              添加到程序坞」，即可作为独立窗口离线运行。
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2.5">
            <div className="text-[12px] font-medium text-[var(--text-primary)]">
              iPhone / iPad（Safari）
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              使用 Safari 打开后点击底部「分享」按钮，选择「添加到主屏幕」，以全屏独立 PWA
              模式获得流畅手势与后台推送支持。
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
