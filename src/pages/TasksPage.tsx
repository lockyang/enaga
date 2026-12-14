import { Navigate, useParams } from 'react-router';
import { TaskListView } from '../features/tasks/TaskListView';
import { useAppLayoutContext } from '../router/layoutContext';
import { ROUTES, isSmartView } from '../router/paths';

export function TasksPage() {
  const { view, listId, tagId } = useParams<{
    view?: string;
    listId?: string;
    tagId?: string;
  }>();
  const layout = useAppLayoutContext();

  if (!listId && !tagId && view !== undefined && !isSmartView(view)) {
    return <Navigate to={ROUTES.TASKS_TODAY} replace />;
  }

  return (
    <TaskListView
      isMobile={layout.isMobile}
      showSidebarToggle
      onToggleSidebar={layout.onToggleSidebar}
      quickAddInputRef={layout.isMobile ? undefined : layout.quickAddInputRef}
      onVisibleTasksChange={layout.onVisibleTasksChange}
    />
  );
}
