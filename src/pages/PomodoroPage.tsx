import { PomodoroView } from '../features/v2/pomodoro/PomodoroView';
import { useAppLayoutContext } from '../router/layoutContext';

export function PomodoroPage() {
  const layout = useAppLayoutContext();

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <PomodoroView
        isMobile={layout.isMobile}
        showSidebarToggle={!layout.isMobile && layout.isTablet}
        onToggleSidebar={layout.onToggleSidebar}
      />
    </div>
  );
}
