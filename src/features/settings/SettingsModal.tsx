import { X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '../../components/ui/dialog';
import { useAppStore } from '../../state/appStore';
import { SettingsTabsContent } from './SettingsTabsContent';

export function SettingsModal() {
  const settingsOpen = useAppStore((state) => state.settingsOpen);
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen);

  return (
    <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
      <DialogContent
        aria-describedby={undefined}
        data-testid="settings-modal"
        hideCloseButton
        className="flex h-[min(620px,82dvh)] max-w-2xl flex-col overflow-hidden p-0"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <DialogTitle className="text-[16px]">设置与同步中心</DialogTitle>
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="关闭设置">
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DialogClose>
        </header>

        <div className="min-h-0 flex-1">
          <SettingsTabsContent />
        </div>
      </DialogContent>
    </Dialog>
  );
}
