export type VernierVariant = 'featured' | 'compact';

export interface VernierGeometry {
  scale: number;
  rulerY: number;
  sigma: number;
  needleH: number;
  glowRadius: number;
  tickSpacing: number;
}

export interface VernierTheme {
  dark: boolean;
  stage: string;
}

export interface VernierDrawOptions {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  displayValue: number;
  min: number;
  max: number;
  step: number;
  majorInterval: number;
  variant: VernierVariant;
  tickSpacingPx?: number | undefined;
  theme?: VernierTheme | undefined;
}

type Rgb = readonly [number, number, number];

/** Dinggao-style crisp rendering cap: never rasterise beyond 2x. */
export const MAX_DPR =
  typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2);

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function getVernierGeometry(
  width: number,
  height: number,
  variant: VernierVariant,
  tickSpacingPx?: number | undefined,
): VernierGeometry {
  const featured = variant === 'featured';
  const scale = featured
    ? clampNumber(width / 540, 0.78, 1.05)
    : clampNumber(width / 420, 0.56, 0.72);
  const fallbackSpacing = (featured ? 12.2 : 10) * scale;

  return {
    scale,
    rulerY: height * (featured ? 0.72 : 0.56),
    sigma: (featured ? 46 : 36) * scale,
    needleH: (featured ? 54 : 44) * scale,
    glowRadius: (featured ? 115 : 82) * scale,
    tickSpacing: tickSpacingPx ?? fallbackSpacing,
  };
}

export function resolveVernierTheme(canvas: HTMLCanvasElement): VernierTheme {
  const dark =
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-theme') === 'dark';
  let stage = dark ? '#060709' : '#f8f9fb';

  if (typeof getComputedStyle === 'function') {
    const cssValue = getComputedStyle(canvas).getPropertyValue('--bg-sidebar').trim();
    if (cssValue) stage = cssValue;
  }

  return { dark, stage };
}

interface TickPalette {
  nearBase: Rgb;
  nearAccent: Rgb;
  far: Rgb;
  farMajorAlpha: number;
  farMinorAlpha: number;
  nearAlphaBase: number;
  nearAlphaGain: number;
  mixPower: number;
  capAccent: Rgb;
  capIdle: Rgb;
  needle: string;
  needleCap: string;
}

function paletteFor(dark: boolean): TickPalette {
  if (dark) {
    return {
      nearBase: [226, 232, 240],
      nearAccent: [56, 189, 248],
      far: [255, 255, 255],
      farMajorAlpha: 0.34,
      farMinorAlpha: 0.18,
      nearAlphaBase: 0.35,
      nearAlphaGain: 0.65,
      mixPower: 0.65,
      capAccent: [56, 189, 248],
      capIdle: [255, 255, 255],
      needle: '#38bdf8',
      needleCap: '#e0f2fe',
    };
  }

  return {
    nearBase: [17, 19, 24],
    nearAccent: [63, 116, 184],
    far: [17, 19, 24],
    farMajorAlpha: 0.34,
    farMinorAlpha: 0.16,
    nearAlphaBase: 0.38,
    nearAlphaGain: 0.62,
    mixPower: 0.85,
    capAccent: [63, 116, 184],
    capIdle: [17, 19, 24],
    needle: '#3f74b8',
    needleCap: '#38bdf8',
  };
}

function rgba(color: Rgb, alpha: number): string {
  return `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`;
}

function mixRgba(base: Rgb, accent: Rgb, mix: number, alpha: number): string {
  const t = clampNumber(mix, 0, 1);
  const r = Math.round(base[0] + (accent[0] - base[0]) * t);
  const g = Math.round(base[1] + (accent[1] - base[1]) * t);
  const b = Math.round(base[2] + (accent[2] - base[2]) * t);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function tickColor(
  gauss: number,
  isMajor: boolean,
  edgeFade: number,
  palette: TickPalette,
): string {
  if (gauss > 0.35) {
    const tBlue = clampNumber((gauss - 0.35) / 0.65, 0, 1);
    const alpha = (palette.nearAlphaBase + palette.nearAlphaGain * gauss) * edgeFade;
    return mixRgba(palette.nearBase, palette.nearAccent, tBlue * palette.mixPower, alpha);
  }

  const alpha = (isMajor ? palette.farMajorAlpha : palette.farMinorAlpha) * edgeFade;
  return rgba(palette.far, alpha);
}

function capColor(gauss: number, edgeFade: number, palette: TickPalette): string {
  if (gauss > 0.45) return rgba(palette.capAccent, gauss * edgeFade);
  return rgba(palette.capIdle, 0.28 * edgeFade);
}

function prepareCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const pixelWidth = Math.round(width * MAX_DPR);
  const pixelHeight = Math.round(height * MAX_DPR);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }

  ctx.setTransform(MAX_DPR, 0, 0, MAX_DPR, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = 'round';
  return ctx;
}

function paintStage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  geometry: VernierGeometry,
  theme: VernierTheme,
): void {
  ctx.fillStyle = theme.stage;
  ctx.fillRect(0, 0, width, height);

  const cx = width / 2;
  const glowY = geometry.rulerY - 8 * geometry.scale;
  const gradient = ctx.createRadialGradient(cx, glowY, 0, cx, glowY, geometry.glowRadius);

  if (theme.dark) {
    gradient.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    gradient.addColorStop(0.55, 'rgba(37, 99, 235, 0.07)');
    gradient.addColorStop(1, 'rgba(5, 6, 8, 0)');
  } else {
    gradient.addColorStop(0, 'rgba(56, 189, 248, 0.15)');
    gradient.addColorStop(0.55, 'rgba(63, 116, 184, 0.05)');
    gradient.addColorStop(1, 'rgba(248, 249, 251, 0)');
  }

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

interface TickFieldOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  displayValue: number;
  min: number;
  max: number;
  step: number;
  majorInterval: number;
  geometry: VernierGeometry;
  palette: TickPalette;
}

function drawTickField(options: TickFieldOptions): void {
  const { ctx, width, displayValue, min, max, step, majorInterval, geometry, palette } = options;
  const { scale, rulerY, sigma, tickSpacing } = geometry;
  const cx = width / 2;
  const totalSteps = Math.floor((max - min) / step);
  const anchor = min < 0 && max > 0 ? 0 : min;

  for (let index = 0; index <= totalSteps; index += 1) {
    const tickValue = min + index * step;
    const rawDx = ((tickValue - displayValue) / step) * tickSpacing;
    if (Math.abs(rawDx) > width * 0.46) continue;

    const edgeFade = clampNumber(1 - Math.abs(rawDx) / (width * 0.44), 0, 1);
    const gauss = Math.exp(-(rawDx * rawDx) / (2 * sigma * sigma));
    const repel = Math.sign(rawDx) * gauss * (1 - gauss) * 7.5 * scale;
    const x = cx + rawDx + repel;
    const stepsFromAnchor = Math.round((tickValue - anchor) / step);
    const isMajor = ((stepsFromAnchor % majorInterval) + majorInterval) % majorInterval === 0;

    const baseH = (isMajor ? 26 : 14) * scale;
    const expandedH = baseH + gauss * (isMajor ? 22 : 16) * scale;
    const yTop = rulerY - expandedH * 0.5;
    const yBot = rulerY + expandedH * 0.5;

    ctx.lineWidth = ((isMajor ? 1.8 : 1.2) + gauss * 0.7) * scale;
    ctx.strokeStyle = tickColor(gauss, isMajor, edgeFade, palette);
    ctx.beginPath();
    ctx.moveTo(x, yTop);
    ctx.lineTo(x, yBot);
    ctx.stroke();

    if (isMajor && edgeFade > 0.15) {
      ctx.fillStyle = capColor(gauss, edgeFade, palette);
      ctx.beginPath();
      ctx.arc(x, yTop - 4.5 * scale, (1.3 + gauss * 0.7) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawNeedle(
  ctx: CanvasRenderingContext2D,
  width: number,
  geometry: VernierGeometry,
  palette: TickPalette,
): void {
  const cx = width / 2;
  const top = geometry.rulerY - geometry.needleH * 0.52;
  const bottom = geometry.rulerY + geometry.needleH * 0.52;

  ctx.strokeStyle = palette.needle;
  ctx.lineWidth = 2.4 * geometry.scale;
  ctx.beginPath();
  ctx.moveTo(cx, top);
  ctx.lineTo(cx, bottom);
  ctx.stroke();

  ctx.fillStyle = palette.needleCap;
  ctx.beginPath();
  ctx.arc(cx, top - 5 * geometry.scale, 2.8 * geometry.scale, 0, Math.PI * 2);
  ctx.fill();
}

export function drawVernierCanvas(options: VernierDrawOptions): void {
  const { canvas, width, height, displayValue, min, max, step, majorInterval } = options;
  if (width <= 0 || height <= 0) return;

  const ctx = prepareCanvas(canvas, width, height);
  if (!ctx) return;

  const theme = options.theme ?? resolveVernierTheme(canvas);
  const geometry = getVernierGeometry(width, height, options.variant, options.tickSpacingPx);
  const palette = paletteFor(theme.dark);

  paintStage(ctx, width, height, geometry, theme);
  drawTickField({
    ctx,
    width,
    displayValue,
    min,
    max,
    step,
    majorInterval,
    geometry,
    palette,
  });
  drawNeedle(ctx, width, geometry, palette);
}
