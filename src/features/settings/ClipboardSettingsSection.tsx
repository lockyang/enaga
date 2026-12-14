import { Copy, Check } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Switch } from '../../components/ui/switch';
import { useAppStore } from '../../state/appStore';

interface ClipboardSettingsSectionProps {
  readonly enabled: boolean;
  readonly onToggle: () => void;
}

/** Renders desktop auto-detection toggle and iOS Shortcuts URL configuration guide. */
export function ClipboardSettingsSection({ enabled, onToggle }: ClipboardSettingsSectionProps) {
  const [copied, setCopied] = useState(false);
  const showToast = useAppStore((s) => s.showToast);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-app-domain';
  const templateUrl = `${origin}/tasks/today?clip=`;

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(templateUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      showToast({ message: '已复制 iOS 快捷指令链接模板' });
    } catch {
      showToast({ message: '复制失败，请手动复制下方链接' });
    }
  };

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-3">
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            切回桌面端自动识别剪贴板日程
          </div>
          <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            仅在获得浏览器剪贴板读取权限后静默检查，不上传任何内容
          </div>
        </div>

        <Switch
          data-testid="settings-enable-clipboard"
          aria-label="切回桌面端自动识别剪贴板日程"
          checked={enabled}
          onCheckedChange={() => onToggle()}
        />
      </div>

      <div className="pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12px] font-medium text-[var(--text-primary)]">
            iOS 免弹窗一键识别（快捷指令方案）
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="copy-shortcut-url-btn"
            onClick={() => void handleCopyTemplate()}
            className="h-7 gap-1 px-2 text-[11px]"
          >
            {copied ? (
              <Check className="h-3 w-3 text-[var(--status-success)]" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{copied ? '已复制' : '复制链接模板'}</span>
          </Button>
        </div>

        <code className="mt-2 block truncate rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
          {templateUrl}
        </code>

        <ol className="mt-2 space-y-1 text-[11px] leading-4 text-[var(--text-secondary)]">
          <li>1. 在 iPhone「快捷指令」新建指令：添加「获取剪贴板」</li>
          <li>2. 添加「URL 编码」（输入为剪贴板文本）</li>
          <li>3. 添加「打开 URL」并填入上方模板 + 编码文本，可绑到轻点背面或动作按钮</li>
        </ol>
      </div>
    </section>
  );
}
