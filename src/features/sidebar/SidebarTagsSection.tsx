import { Hash, Pencil, Plus } from 'lucide-react';
import { m } from 'motion/react';
import type { TagEntity } from '../../core/types';
import { useI18n } from '../../i18n';
import { useAppNavigation } from '../../router/useAppNavigation';
import { useAppStore } from '../../state/appStore';
import { SPRING_SNAPPY } from '../../ui/motion/presets';
import { RollingNumber } from '../../ui/motion/RollingNumber';
import { resolvePaletteColor } from '../../ui/palette';

interface SidebarTagsSectionProps {
  readonly tags: readonly TagEntity[];
  readonly tagCounts: Readonly<Record<string, number>>;
  readonly onCreateTag: () => void;
  readonly onEditTag: (tag: TagEntity) => void;
  readonly onSelect?: (() => void) | undefined;
}

interface TagRowProps {
  readonly tag: TagEntity;
  readonly isActive: boolean;
  readonly dotColor: string;
  readonly count: number;
  readonly onOpen: () => void;
  readonly onEdit: () => void;
}

function TagRow({ tag, isActive, dotColor, count, onOpen, onEdit }: TagRowProps) {
  const { t } = useI18n();
  return (
    <div
      className={`group relative flex h-8 items-center justify-between rounded-[var(--radius-sm)] pr-1.5 pl-2.5 transition-[background-color,color,transform] duration-[var(--dur-instant)] active:scale-[0.98] ${
        isActive
          ? 'text-[var(--text-primary)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
      }`}
    >
      {isActive ? (
        <m.span
          layoutId="sidebar-active-pill"
          transition={SPRING_SNAPPY}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[var(--radius-sm)] bg-[var(--bg-selected)]"
        />
      ) : null}

      <button
        type="button"
        data-testid={`sidebar-tag-${tag.id}`}
        aria-current={isActive ? 'page' : undefined}
        onClick={onOpen}
        className="relative z-10 flex min-w-0 flex-1 items-center gap-2 text-left text-[13px] font-medium"
      >
        <span
          aria-hidden="true"
          style={{ backgroundColor: dotColor }}
          className="h-1.5 w-1.5 shrink-0 rounded-full transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] group-hover:scale-125"
        />
        <Hash className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
        <span className="truncate">{tag.name}</span>
      </button>

      <div className="relative z-10 flex items-center gap-1">
        <button
          type="button"
          aria-label={t('sidebar.editTagAria', { name: tag.name })}
          onClick={onEdit}
          className="hidden h-5 w-5 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-transform duration-[var(--dur-instant)] group-hover:flex hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] active:scale-90"
        >
          <Pencil className="h-3 w-3" />
        </button>
        <RollingNumber
          value={count}
          className="min-w-[16px] justify-end text-right text-[11px] font-medium text-[var(--text-muted)]"
        />
      </div>
    </div>
  );
}

export function SidebarTagsSection({
  tags,
  tagCounts,
  onCreateTag,
  onEditTag,
  onSelect,
}: SidebarTagsSectionProps) {
  const { t } = useI18n();
  const { route, openTag } = useAppNavigation();
  const resolvedTheme = useAppStore((state) => state.resolvedTheme);

  const handleOpenTag = (tagId: string) => {
    openTag(tagId);
    onSelect?.();
  };

  return (
    <section aria-label={t('sidebar.tagsAria')} className="mt-4">
      <div className="mb-1 flex items-center justify-between px-2">
        <span className="text-[11px] font-medium tracking-wide text-[var(--text-muted)]">
          {t('nav.tags')}
        </span>
        <button
          type="button"
          data-testid="create-tag-btn"
          aria-label={t('sidebar.createTag')}
          title={t('sidebar.createTag')}
          onClick={onCreateTag}
          className="group flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-[background-color,color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-90"
        >
          <Plus className="h-3.5 w-3.5 transition-transform duration-[var(--dur-normal)] ease-[var(--ease-spring)] group-hover:rotate-90" />
        </button>
      </div>

      <div className="flex flex-col gap-0.5">
        {tags.length === 0 ? (
          <p className="px-2.5 py-1.5 text-[12px] text-[var(--text-muted)]">
            {t('sidebar.noTags')}
          </p>
        ) : (
          tags.map((tag) => (
            <TagRow
              key={tag.id}
              tag={tag}
              isActive={route.section === 'tasks' && route.activeTagId === tag.id}
              dotColor={resolvePaletteColor(tag.color, resolvedTheme)}
              count={tagCounts[tag.id] ?? 0}
              onOpen={() => handleOpenTag(tag.id)}
              onEdit={() => onEditTag(tag)}
            />
          ))
        )}
      </div>
    </section>
  );
}
