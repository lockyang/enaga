import { SearchPanel } from './SearchPanel';

export function SearchView() {
  return (
    <section
      aria-label="搜索"
      data-testid="mobile-search-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]"
    >
      <SearchPanel isMobile />
    </section>
  );
}
