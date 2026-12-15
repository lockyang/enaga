import { useI18n } from '../../i18n';
import { SearchPanel } from './SearchPanel';

export function SearchView() {
  const { t } = useI18n();

  return (
    <section
      aria-label={t('search.viewAriaLabel')}
      data-testid="mobile-search-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]"
    >
      <SearchPanel isMobile />
    </section>
  );
}
