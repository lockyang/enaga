import { Dialog, DialogContent, DialogTitle } from '../../components/ui/dialog';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { SearchPanel } from './SearchPanel';

export function SearchModal() {
  const { t } = useI18n();
  const searchOpen = useAppStore((state) => state.searchOpen);
  const setSearchOpen = useAppStore((state) => state.setSearchOpen);

  return (
    <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
      <DialogContent
        aria-describedby={undefined}
        data-testid="search-modal"
        hideCloseButton
        className="top-[14vh] flex h-[min(560px,74dvh)] max-w-2xl translate-y-0 flex-col overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">{t('search.modalTitle')}</DialogTitle>
        <SearchPanel autoFocus onClose={() => setSearchOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
