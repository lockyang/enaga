import { EisenhowerView } from '../features/v2/eisenhower/EisenhowerView';
import { useAppLayoutContext } from '../router/layoutContext';

export function EisenhowerPage() {
  const layout = useAppLayoutContext();

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <EisenhowerView
        isMobile={layout.isMobile}
        showSidebarToggle={!layout.isMobile && layout.isTablet}
        onToggleSidebar={layout.onToggleSidebar}
      />
    </div>
  );
}
