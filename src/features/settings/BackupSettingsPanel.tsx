import { Download, History, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { repos } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import type { BackupFileInfo } from '../../sync/syncTypes';
import { downloadJsonFile } from './settingsUtils';

function useDriveBackups(canFetch: boolean) {
  const { t } = useI18n();
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!canFetch) {
      setBackups([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setBackups(await syncController.listDriveBackups());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('backup.driveLoadError'));
    } finally {
      setLoading(false);
    }
  }, [canFetch, t]);

  useEffect(() => {
    if (!canFetch) return;
    let active = true;
    syncController
      .listDriveBackups()
      .then((list) => {
        if (active) {
          setBackups(list);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : t('backup.driveLoadError'));
        }
      });
    return () => {
      active = false;
    };
  }, [canFetch, t]);

  return { backups: canFetch ? backups : [], loading, error, refresh };
}

function LocalBackupCard({
  busy,
  feedback,
  onExport,
  onImportFile,
}: {
  readonly busy: boolean;
  readonly feedback: string | null;
  readonly onExport: () => void;
  readonly onImportFile: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
      <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
        {t('backup.localTitle')}
      </h3>
      <p className="mt-1 text-[12px] text-[var(--text-secondary)]">{t('backup.localDesc')}</p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          data-testid="backup-export-btn"
          disabled={busy}
          onClick={onExport}
          className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{t('backup.exportBtn')}</span>
        </button>

        <button
          type="button"
          data-testid="backup-import-btn"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>{t('backup.importBtn')}</span>
        </button>

        <input
          ref={fileInputRef}
          data-testid="backup-import-input"
          type="file"
          accept=".json,application/json"
          onChange={onImportFile}
          className="hidden"
        />
      </div>

      {feedback ? (
        <p className="mt-2.5 text-[12px] text-[var(--accent-cobalt)]">{feedback}</p>
      ) : null}
    </section>
  );
}

function DriveBackupsCard({
  isConnected,
  backups,
  loading,
  error,
  busy,
  onRefresh,
  onRestore,
}: {
  readonly isConnected: boolean;
  readonly backups: readonly BackupFileInfo[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly busy: boolean;
  readonly onRefresh: () => void;
  readonly onRestore: (backup: BackupFileInfo) => void;
}) {
  const { t } = useI18n();

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <History className="h-4 w-4 text-[var(--text-muted)]" />
          <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
            {t('backup.driveTitle')}
          </h3>
        </div>
        {isConnected ? (
          <button
            type="button"
            aria-label={t('backup.driveRefreshAria')}
            disabled={loading}
            onClick={onRefresh}
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {!isConnected ? (
        <p className="mt-2 text-[12px] text-[var(--text-muted)]">{t('backup.driveConnectHint')}</p>
      ) : error ? (
        <p className="mt-2 text-[12px] text-[var(--status-danger)]">{error}</p>
      ) : backups.length === 0 ? (
        <p className="mt-2 text-[12px] text-[var(--text-muted)]">
          {loading ? t('backup.driveLoading') : t('backup.driveEmpty')}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
          {backups.map((backup) => (
            <li key={backup.id} className="flex items-center justify-between py-2">
              <div>
                <div className="tabular-readout text-[13px] font-medium text-[var(--text-primary)]">
                  {backup.date}
                </div>
                <div className="tabular-readout text-[11px] text-[var(--text-muted)]">
                  {backup.name}
                </div>
              </div>
              <button
                type="button"
                data-testid={`restore-backup-${backup.id}`}
                disabled={busy}
                onClick={() => onRestore(backup)}
                className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] px-2.5 text-[12px] font-medium text-[var(--accent-cobalt)] hover:bg-[var(--accent-subtle)] disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t('backup.restoreBtn')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function BackupSettingsPanel() {
  const { setLanguage: setLanguagePreference, t } = useI18n();
  const syncStatus = useAppStore((state) => state.syncState.status);
  const setThemePreference = useAppStore((state) => state.setThemePreference);
  const showToast = useAppStore((state) => state.showToast);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const isConnected = syncStatus !== 'unauthenticated' && syncStatus !== 'auth_required';
  const { backups, loading, error, refresh } = useDriveBackups(isConnected);

  const syncSettingsToStore = async () => {
    const nextSettings = await repos.getSettings();
    setThemePreference(nextSettings.theme);
    if (nextSettings.language) setLanguagePreference(nextSettings.language);
  };

  const handleExport = async () => {
    setBusy(true);
    try {
      const json = await syncController.exportLocalJson();
      const today = new Date().toISOString().slice(0, 10);
      downloadJsonFile(`enaga-backup-${today}.json`, json);
      setFeedback(t('backup.exportedFeedback'));
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setFeedback(null);
    try {
      await syncController.importLocalJson(await file.text());
      await syncSettingsToStore();
      setFeedback(t('backup.importedFeedback', { name: file.name }));
      showToast({ message: t('backup.importedToast') });
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : t('backup.importError'));
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreBackup = async (backup: BackupFileInfo) => {
    setBusy(true);
    setFeedback(null);
    try {
      await syncController.restoreDriveBackup(backup.id);
      await syncSettingsToStore();
      setFeedback(t('backup.restoredFeedback', { date: backup.date }));
      showToast({ message: t('backup.restoredToast', { date: backup.date }) });
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : t('backup.restoreError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="backup-settings-panel" className="flex flex-col gap-4">
      <LocalBackupCard
        busy={busy}
        feedback={feedback}
        onExport={() => void handleExport()}
        onImportFile={(e) => void handleImportFile(e)}
      />
      <DriveBackupsCard
        isConnected={isConnected}
        backups={backups}
        loading={loading}
        error={error}
        busy={busy}
        onRefresh={() => void refresh()}
        onRestore={(b) => void handleRestoreBackup(b)}
      />
    </div>
  );
}
