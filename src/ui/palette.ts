import { t, type ResolvedLocale, type TranslationKey } from '../i18n';

export interface PresetColor {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly light: string;
  readonly dark: string;
}

export const PRESET_COLORS: readonly PresetColor[] = [
  { id: 'cobalt', name: 'Mist Blue', label: '雾霾蓝', light: '#3F74B8', dark: '#689EE3' },
  { id: 'ice', name: 'Ice', label: '冰蓝', light: '#0EA5E9', dark: '#7CC4FF' },
  { id: 'teal', name: 'Teal', label: '冷青', light: '#0D9488', dark: '#2DD4BF' },
  { id: 'emerald', name: 'Emerald', label: '松绿', light: '#16A34A', dark: '#4ADE80' },
  { id: 'indigo', name: 'Indigo', label: '靛蓝', light: '#4F46E5', dark: '#818CF8' },
  { id: 'amber', name: 'Amber', label: '琥珀', light: '#D97706', dark: '#FBBF24' },
  { id: 'coral', name: 'Coral', label: '珊瑚红', light: '#E5484D', dark: '#F25F63' },
  { id: 'plum', name: 'Plum', label: '冷紫灰', light: '#7C3AED', dark: '#A78BFA' },
  { id: 'graphite', name: 'Graphite', label: '石墨', light: '#4B5563', dark: '#9CA3AF' },
  { id: 'slate', name: 'Slate', label: '银灰', light: '#64748B', dark: '#94A3B8' },
] as const;

export const DEFAULT_PRESET_COLOR: PresetColor = PRESET_COLORS[0]!;

function findPresetColor(color: string | null | undefined): PresetColor | undefined {
  if (!color) return undefined;
  const normalized = color.trim().toLowerCase();
  if (!normalized) return undefined;
  return PRESET_COLORS.find(
    (item) =>
      item.id === normalized ||
      item.name.toLowerCase() === normalized ||
      item.light.toLowerCase() === normalized ||
      item.dark.toLowerCase() === normalized,
  );
}

function detectDocumentTheme(): 'light' | 'dark' {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
    return 'dark';
  }
  return 'light';
}

export function getPresetColor(color: string | null | undefined): PresetColor {
  return findPresetColor(color) ?? DEFAULT_PRESET_COLOR;
}

const PALETTE_LABEL_KEYS: Record<string, TranslationKey> = {
  cobalt: 'palette.cobalt',
  ice: 'palette.ice',
  teal: 'palette.teal',
  emerald: 'palette.emerald',
  indigo: 'palette.indigo',
  amber: 'palette.amber',
  coral: 'palette.coral',
  plum: 'palette.plum',
  graphite: 'palette.graphite',
  slate: 'palette.slate',
};

export function getPresetColorLabel(preset: PresetColor, locale?: ResolvedLocale): string {
  const key = PALETTE_LABEL_KEYS[preset.id];
  return key ? t(key, undefined, locale) : preset.name;
}

export function resolvePaletteColor(
  color: string | null | undefined,
  theme?: 'light' | 'dark',
): string {
  const activeTheme = theme ?? detectDocumentTheme();
  const preset = findPresetColor(color);
  if (preset) {
    return activeTheme === 'dark' ? preset.dark : preset.light;
  }
  if (color && color.trim().length > 0) {
    return color.trim();
  }
  return activeTheme === 'dark' ? DEFAULT_PRESET_COLOR.dark : DEFAULT_PRESET_COLOR.light;
}
