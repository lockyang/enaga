import { CalendarView } from '../features/v2/calendar/CalendarView';
import { useAppLayoutContext } from '../router/layoutContext';

export function CalendarPage() {
  const layout = useAppLayoutContext();

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <CalendarView
        isMobile={layout.isMobile}
        showSidebarToggle={!layout.isMobile && layout.isTablet}
        onToggleSidebar={layout.onToggleSidebar}
      />
    </div>
  );
}
