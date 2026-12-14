import { BookOpen, Cloud, Sparkles, X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { Button } from '../../components/ui/button';
import type { SmartViewType } from '../../db/repositories';
import { useAppStore } from '../../state/appStore';
import { SPRING_GENTLE } from '../../ui/motion/presets';
import { QUICK_TRY_EXAMPLES } from './onboardingContent';

interface TaskEmptyOnboardingProps {
  readonly effectiveView: SmartViewType;
  readonly totalTaskCount: number | null;
  readonly isMobile: boolean;
}

const WELCOME_VIEWS = new Set<SmartViewType>(['today', 'inbox', 'all']);

function getCalmEmptyCopy(
  effectiveView: SmartViewType,
  isMobile: boolean,
): {
  title: string;
  subtitle: string;
} {
  if (effectiveView === 'trash') {
    return { title: '垃圾桶为空', subtitle: '删除的任务会在此保留 30 天，随时可恢复' };
  }
  if (effectiveView === 'completed') {
    return { title: '暂无已完成任务', subtitle: '完成任务后会按日期归档展示，也可加载年度历史' };
  }
  if (effectiveView === 'next7') {
    return {
      title: '未来 7 天暂无待办',
      subtitle: isMobile ? '点击右下角 + 安排新的日程' : '在上方输入「下周一 开会」即可排入日程',
    };
  }
  return {
    title: '暂无任务',
    subtitle: isMobile
      ? '点击右下角 + 快速添加，按 ? 或在侧栏打开使用指南'
      : '输入标题按回车创建 · 按 N 快速输入 · 按 ? 查看快捷键与指南',
  };
}

function WelcomeExamplesGrid({ onTryExample }: { readonly onTryExample: (input: string) => void }) {
  return (
    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
      {QUICK_TRY_EXAMPLES.map((item) => (
        <button
          key={item.id}
          type="button"
          data-testid={`onboarding-try-${item.id}`}
          onClick={() => onTryExample(item.input)}
          className="group flex flex-col items-start rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left transition-colors hover:border-[var(--accent-cobalt)] hover:bg-[var(--bg-hover)]"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-primary)]">{item.label}</span>
            <span className="text-[11px] text-[var(--text-muted)]">{item.description}</span>
          </div>
          <span className="mt-1 w-full truncate font-mono text-[11px] text-[var(--accent-cobalt)]">
            {item.input}
          </span>
        </button>
      ))}
    </div>
  );
}

function WelcomeOnboardingCard({
  isMobile,
  onTryExample,
  onOpenGuide,
  onOpenSync,
  onDismiss,
}: {
  readonly isMobile: boolean;
  readonly onTryExample: (input: string) => void;
  readonly onOpenGuide: () => void;
  readonly onOpenSync: () => void;
  readonly onDismiss: () => void;
}) {
  return (
    <m.div
      key="welcome-onboarding-card"
      data-testid="welcome-onboarding-card"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={SPRING_GENTLE}
      className="mx-auto w-full max-w-2xl px-4 py-4 md:px-6 md:py-5"
    >
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-cobalt)]" />
              <span>欢迎使用 · 点选示例立即体验智能解析</span>
            </div>
            <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
              {isMobile
                ? '点下方示例会自动填入快速添加面板，确认后即可创建任务。'
                : '点下方示例会自动填入上方输入框，实时预览标签拆解，按回车即可创建。'}
            </p>
          </div>

          <button
            type="button"
            data-testid="dismiss-welcome-card"
            aria-label="不再提示入门引导"
            onClick={onDismiss}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <WelcomeExamplesGrid onTryExample={onTryExample} />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="onboarding-open-guide"
              onClick={onOpenGuide}
              className="h-7 gap-1.5 text-[12px]"
            >
              <BookOpen className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" aria-hidden="true" />
              <span>打开完整指南</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="onboarding-open-sync"
              onClick={onOpenSync}
              className="h-7 gap-1.5 text-[12px] text-[var(--text-secondary)]"
            >
              <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
              <span>连接 Google Drive 同步</span>
            </Button>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="text-[11px] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            不再提示
          </button>
        </div>
      </div>
    </m.div>
  );
}

export function TaskEmptyOnboarding({
  effectiveView,
  totalTaskCount,
  isMobile,
}: TaskEmptyOnboardingProps) {
  const welcomeDismissed = useAppStore((s) => s.onboarding.dismissed.welcomeCard);
  const dismissOnboardingTip = useAppStore((s) => s.dismissOnboardingTip);
  const openGuide = useAppStore((s) => s.openGuide);
  const openSettingsTab = useAppStore((s) => s.openSettingsTab);
  const setQuickAddDraft = useAppStore((s) => s.setQuickAddDraft);
  const setQuickAddOpen = useAppStore((s) => s.setQuickAddOpen);

  if (totalTaskCount === null) {
    return null;
  }

  const showWelcome = totalTaskCount === 0 && !welcomeDismissed && WELCOME_VIEWS.has(effectiveView);

  const handleTryExample = (input: string) => {
    setQuickAddDraft(input);
    if (isMobile) {
      setQuickAddOpen(true);
    }
  };

  if (showWelcome) {
    return (
      <AnimatePresence>
        <WelcomeOnboardingCard
          isMobile={isMobile}
          onTryExample={handleTryExample}
          onOpenGuide={() => openGuide('quickstart')}
          onOpenSync={() => openSettingsTab('sync')}
          onDismiss={() => dismissOnboardingTip('welcomeCard')}
        />
      </AnimatePresence>
    );
  }

  const copy = getCalmEmptyCopy(effectiveView, isMobile);

  return (
    <AnimatePresence>
      <m.div
        key="empty-state"
        data-testid="task-empty-state"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={SPRING_GENTLE}
        className="flex flex-col items-center justify-center px-6 py-14 text-center"
      >
        <p className="text-[14px] text-[var(--text-secondary)]">{copy.title}</p>
        <p className="mt-1 text-[12px] text-[var(--text-muted)]">{copy.subtitle}</p>
      </m.div>
    </AnimatePresence>
  );
}
