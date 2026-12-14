export type NoiseKind = 'brown' | 'white';

export interface WhiteNoiseEngine {
  isSupported: () => boolean;
  isPlaying: () => boolean;
  getKind: () => NoiseKind;
  setKind: (kind: NoiseKind) => void;
  toggle: () => boolean;
  stop: () => void;
  dispose: () => void;
}

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type?: string;
  };
}

interface ActiveNoiseGraph {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
}

const NOISE_LOOP_SECONDS = 6;
const CROSSFADE_SECONDS = 0.05;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (typeof window.AudioContext === 'function') return window.AudioContext;
  const webkitCtx = (window as WebkitWindow).webkitAudioContext;
  return typeof webkitCtx === 'function' ? webkitCtx : null;
}

/** Keeps iOS hardware mute switch respected (`ambient`) rather than hijacking media playback. */
function configureAmbientAudioSession(): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as NavigatorWithAudioSession;
  if (!nav.audioSession) return;
  try {
    nav.audioSession.type = 'ambient';
  } catch {
    // Ignore unsupported audioSession mutation errors
  }
}

function generateRawNoise(totalSamples: number, kind: NoiseKind): Float32Array {
  const raw = new Float32Array(totalSamples);
  if (kind === 'white') {
    for (let i = 0; i < totalSamples; i += 1) {
      raw[i] = (Math.random() * 2 - 1) * 0.28;
    }
    return raw;
  }

  let lastOut = 0;
  let dcEstimate = 0;
  for (let i = 0; i < totalSamples; i += 1) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.03 * white) / 1.03;
    dcEstimate = dcEstimate * 0.999 + lastOut * 0.001;
    raw[i] = Math.max(-1, Math.min(1, (lastOut - dcEstimate) * 4.5));
  }
  return raw;
}

function createNoiseBuffer(ctx: AudioContext, kind: NoiseKind): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44_100;
  const requestedLength = Math.max(1, Math.round(sampleRate * NOISE_LOOP_SECONDS));
  const buffer = ctx.createBuffer(1, requestedLength, sampleRate);
  const channel = buffer.getChannelData(0);
  const actualLength = channel.length;
  if (actualLength <= 0) return buffer;

  const fadeSamples = Math.min(
    Math.round(sampleRate * CROSSFADE_SECONDS),
    Math.floor(actualLength / 4),
  );
  const raw = generateRawNoise(actualLength + fadeSamples, kind);

  for (let i = 0; i < actualLength; i += 1) {
    const headSample = raw[i] ?? 0;
    if (fadeSamples > 0 && i < fadeSamples) {
      const t = i / fadeSamples;
      const fadeIn = Math.sin(t * Math.PI * 0.5);
      const fadeOut = Math.cos(t * Math.PI * 0.5);
      channel[i] = headSample * fadeIn + (raw[actualLength + i] ?? 0) * fadeOut;
    } else {
      channel[i] = headSample;
    }
  }
  return buffer;
}

function unlockAudioContext(ctx: AudioContext): void {
  try {
    const silent = ctx.createBuffer(1, 1, ctx.sampleRate || 44_100);
    const unlockSource = ctx.createBufferSource();
    unlockSource.buffer = silent;
    unlockSource.connect(ctx.destination);
    unlockSource.start(0);
    unlockSource.disconnect();
  } catch {
    // Ignore unlock failures on constrained/mock contexts
  }
}

function disconnectGraph(graph: ActiveNoiseGraph | null): void {
  if (!graph) return;
  try {
    graph.source.stop();
  } catch {
    // Ignore already-stopped source errors
  }
  graph.source.disconnect();
  graph.filter.disconnect();
  graph.gain.disconnect();
}

function startNoiseGraph(
  audioCtx: AudioContext,
  kind: NoiseKind,
  bufferCache: Map<NoiseKind, AudioBuffer>,
): ActiveNoiseGraph {
  let buffer = bufferCache.get(kind);
  if (!buffer) {
    buffer = createNoiseBuffer(audioCtx, kind);
    bufferCache.set(kind, buffer);
  }

  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  if (typeof buffer.duration === 'number' && buffer.duration > 0) {
    source.loopStart = 0;
    source.loopEnd = buffer.duration;
  }

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = kind === 'brown' ? 680 : 2800;

  const gain = audioCtx.createGain();
  gain.gain.value = kind === 'brown' ? 0.52 : 0.24;

  source.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  source.start(0);

  return { source, filter, gain };
}

export function createWhiteNoiseEngine(initialKind: NoiseKind = 'brown'): WhiteNoiseEngine {
  let ctx: AudioContext | null = null;
  let graph: ActiveNoiseGraph | null = null;
  let kind: NoiseKind = initialKind;
  let playing = false;
  let unlocked = false;
  let listenersAttached = false;
  const bufferCache = new Map<NoiseKind, AudioBuffer>();

  const handleResumeIfPlaying = () => {
    if (!playing || !ctx) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {});
    }
  };

  const setListenersActive = (active: boolean) => {
    if (listenersAttached === active) return;
    listenersAttached = active;
    const method = active ? 'addEventListener' : 'removeEventListener';
    if (typeof document !== 'undefined') {
      document[method]('visibilitychange', handleResumeIfPlaying);
    }
    ctx?.[method]?.('statechange', handleResumeIfPlaying);
  };

  const startLoopNodes = (audioCtx: AudioContext) => {
    disconnectGraph(graph);
    graph = startNoiseGraph(audioCtx, kind, bufferCache);
  };

  const start = (): boolean => {
    if (playing) return true;
    configureAmbientAudioSession();

    if (!ctx) {
      const AudioCtor = getAudioContextConstructor();
      if (!AudioCtor) return false;
      ctx = new AudioCtor();
    }
    if (!unlocked) {
      unlockAudioContext(ctx);
      unlocked = true;
    }
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {});
    }

    startLoopNodes(ctx);
    playing = true;
    setListenersActive(true);
    return true;
  };

  const stop = () => {
    playing = false;
    setListenersActive(false);
    disconnectGraph(graph);
    graph = null;
    if (ctx && typeof ctx.suspend === 'function') {
      void ctx.suspend().catch(() => {});
    }
  };

  const dispose = () => {
    stop();
    bufferCache.clear();
    unlocked = false;
    if (ctx) {
      const closing = ctx;
      ctx = null;
      void closing.close().catch(() => {});
    }
  };

  return {
    isSupported: () => getAudioContextConstructor() !== null,
    isPlaying: () => playing,
    getKind: () => kind,
    setKind: (nextKind: NoiseKind) => {
      if (kind === nextKind) return;
      kind = nextKind;
      if (playing && ctx) {
        if (ctx.state !== 'running') void ctx.resume().catch(() => {});
        startLoopNodes(ctx);
      }
    },
    toggle: () => {
      if (playing) {
        stop();
        return false;
      }
      return start();
    },
    stop,
    dispose,
  };
}
