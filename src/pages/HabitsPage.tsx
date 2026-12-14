import { HabitsView } from '../features/v2/habits/HabitsView';
import { useAppLayoutContext } from '../router/layoutContext';

export function HabitsPage() {
  const layout = useAppLayoutContext();

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <HabitsView
        isMobile={layout.isMobile}
        showSidebarToggle={!layout.isMobile && layout.isTablet}
        onToggleSidebar={layout.onToggleSidebar}
      />
    </div>
  );
}
