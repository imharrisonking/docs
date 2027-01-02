type AudioContextCtor = typeof AudioContext
type OfflineAudioContextCtor = typeof OfflineAudioContext

let audioContext: AudioContext | null = null
let decodeContext: BaseAudioContext | null = null
let contextRunningSinceMs = 0
const bufferCache = new Map<string, AudioBuffer>()
const pendingDecodes = new Map<string, Promise<AudioBuffer>>()
const registeredPreloadUris = new Set<string>()
const reusableAudioCache = new Map<string, HTMLAudioElement>()
const activeAudioToken = new WeakMap<HTMLAudioElement, symbol>()
let unlockListenersInstalled = false
let hasPlayedSilentUnlock = false

/**
 * Delay (seconds) applied when starting a buffer right as a suspended/interrupted
 * AudioContext wakes up so Safari/CoreAudio hardware fade-in never swallows
 * ultra-short transients like `click-soft` (6.5 ms).
 */
const COLD_WAKEUP_LEAD_IN_S = 0.025
const WARM_CONTEXT_WINDOW_MS = 120

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  return (
    (typeof AudioContext !== 'undefined' ? AudioContext : undefined) ??
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextCtor })
      .webkitAudioContext ??
    null
  )
}

function getOfflineAudioContextCtor(): OfflineAudioContextCtor | null {
  if (typeof window === 'undefined') return null
  return (
    (typeof OfflineAudioContext !== 'undefined'
      ? OfflineAudioContext
      : undefined) ??
    window.OfflineAudioContext ??
    (window as unknown as {
      webkitOfflineAudioContext?: OfflineAudioContextCtor
    }).webkitOfflineAudioContext ??
    null
  )
}

export function hasWebAudioSupport(): boolean {
  return getAudioContextCtor() !== null
}

function markContextRunning(ctx: AudioContext): void {
  if (ctx.state === 'running' && contextRunningSinceMs === 0) {
    contextRunningSinceMs =
      typeof performance !== 'undefined' ? performance.now() : Date.now()
  } else if (ctx.state !== 'running') {
    contextRunningSinceMs = 0
  }
}

export function getExistingAudioContext(): AudioContext | null {
  if (!audioContext || audioContext.state === 'closed') return null
  return audioContext
}

function discardStalledAudioContext(stalled: AudioContext): void {
  if (audioContext !== stalled) return
  audioContext = null
  hasPlayedSilentUnlock = false
  contextRunningSinceMs = 0
  try {
    void stalled.close?.().catch(() => {})
  } catch {
    // Ignore close errors.
  }
}

export function getAudioContext(): AudioContext {
  if (!audioContext || audioContext.state === 'closed') {
    const Ctor = getAudioContextCtor()
    if (!Ctor) {
      throw new Error('Web Audio API is not available in this environment.')
    }
    const created = new Ctor()
    audioContext = created
    hasPlayedSilentUnlock = false
    contextRunningSinceMs = 0
    markContextRunning(created)
    if (typeof created.addEventListener === 'function') {
      created.addEventListener('statechange', () => {
        if (audioContext !== created) return
        markContextRunning(created)
        if (created.state !== 'running') {
          hasPlayedSilentUnlock = false
        }
      })
    }
  }
  return audioContext
}

/**
 * Returns an AudioContext suitable for `decodeAudioData()`.
 * Prefers a lightweight `OfflineAudioContext` when the live `AudioContext` has
 * not been created yet so eager pre-decoding on page load triggers zero
 * browser autoplay console warnings while still producing AudioBuffers playable
 * on the live context with 0 ms decode latency on the very first click.
 */
function getDecodeContext(): BaseAudioContext {
  if (audioContext && audioContext.state !== 'closed') {
    return audioContext
  }
  if (!decodeContext) {
    const OfflineCtor = getOfflineAudioContextCtor()
    if (OfflineCtor) {
      try {
        decodeContext = new OfflineCtor(1, 1, 48000)
        return decodeContext
      } catch {
        // Fall back to live AudioContext below.
      }
    }
    return getAudioContext()
  }
  return decodeContext
}

export async function decodeAudioData(dataUri: string): Promise<AudioBuffer> {
  const cached = bufferCache.get(dataUri)
  if (cached) return cached

  const pending = pendingDecodes.get(dataUri)
  if (pending) return pending

  const promise = (async () => {
    const ctx = getDecodeContext()
    const base64 = dataUri.split(',')[1]
    if (!base64) {
      throw new Error('Invalid audio data URI')
    }
    const binaryString = atob(base64)
    const bytes = new Uint8Array(binaryString.length)
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i)
    }

    const audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0))
    bufferCache.set(dataUri, audioBuffer)
    return audioBuffer
  })()

  pendingDecodes.set(dataUri, promise)
  try {
    return await promise
  } finally {
    if (pendingDecodes.get(dataUri) === promise) {
      pendingDecodes.delete(dataUri)
    }
  }
}

export function preloadSounds(dataUris: Iterable<string>): void {
  if (!hasWebAudioSupport()) return
  for (const uri of dataUris) {
    if (bufferCache.has(uri) || pendingDecodes.has(uri)) continue
    void decodeAudioData(uri).catch(() => {
      // Retry lazily on next gesture if decode fails before unlock.
    })
  }
}

function playSilentUnlockBuffer(ctx: AudioContext): void {
  if (hasPlayedSilentUnlock) return
  try {
    const silent = ctx.createBuffer(1, 1, 22050)
    const source = ctx.createBufferSource()
    source.buffer = silent
    source.connect(ctx.destination)
    source.start(0)
    if (ctx.state === 'running') {
      hasPlayedSilentUnlock = true
      markContextRunning(ctx)
    }
  } catch {
    // Ignore restricted environments.
  }
}

/**
 * Synchronously unlocks Web Audio inside a real user gesture (`pointerdown`,
 * `mousedown`, `mouseup`, `touchstart`, `touchend`, `keydown`, `click`) and
 * pre-decodes all registered UI sounds so subsequent clicks play reliably
 * across Safari, Chrome, and Firefox.
 */
export function unlockAudioEngine(): void {
  if (!hasWebAudioSupport()) return
  try {
    const ctx = getAudioContext()
    if (ctx.state !== 'running') {
      contextRunningSinceMs = 0
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            markContextRunning(ctx)
            playSilentUnlockBuffer(ctx)
          }
        })
        .catch(() => {})
    }
    playSilentUnlockBuffer(ctx)
    if (registeredPreloadUris.size > 0) {
      preloadSounds(registeredPreloadUris)
    }
  } catch {
    // Silently ignore restricted environments.
  }
}

export function installAudioUnlock(preloadUris: ReadonlyArray<string>): void {
  for (const uri of preloadUris) {
    registeredPreloadUris.add(uri)
  }

  if (typeof window === 'undefined' || !hasWebAudioSupport()) return

  // Eagerly pre-decode via OfflineAudioContext when available (or if live context
  // is already running) so the very first click never waits on decodeAudioData.
  if (
    getOfflineAudioContextCtor() !== null ||
    (audioContext && audioContext.state === 'running')
  ) {
    preloadSounds(registeredPreloadUris)
  }

  if (unlockListenersInstalled) return
  unlockListenersInstalled = true

  const onUserGesture = () => {
    const needsUnlock =
      !audioContext ||
      audioContext.state !== 'running' ||
      !hasPlayedSilentUnlock
    const hasUncached = Array.from(registeredPreloadUris).some(
      (uri) => !bufferCache.has(uri) && !pendingDecodes.has(uri),
    )
    if (needsUnlock || hasUncached) {
      unlockAudioEngine()
    }
  }

  // Listen only to WebKit-blessed user-activation events (`click`, `mouseup`,
  // `touchend`, `keydown`) so Safari never instantiates a locked `AudioContext`
  // prematurely on `pointerdown`/`mousedown` before the click completes.
  const options: AddEventListenerOptions = { capture: true, passive: true }
  window.addEventListener('mouseup', onUserGesture, options)
  window.addEventListener('touchend', onUserGesture, options)
  window.addEventListener('keydown', onUserGesture, options)
  window.addEventListener('click', onUserGesture, options)

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && audioContext) {
        markContextRunning(audioContext)
        if (audioContext.state !== 'running') {
          hasPlayedSilentUnlock = false
        }
      }
    })
  }
}

export interface PlaySoundOptions {
  volume?: number
  playbackRate?: number
  onEnd?: () => void
  /**
   * When true (used for passive hover sounds like Vernier ticks), skip playback
   * if the AudioContext is not yet running instead of queuing behind `resume()`.
   */
  requireRunning?: boolean
}

export interface SoundPlayback {
  stop: () => void
}

function getReusableAudioElement(dataUri: string): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null
  let audio = reusableAudioCache.get(dataUri)
  if (!audio) {
    audio = new Audio(dataUri)
    audio.preload = 'auto'
    reusableAudioCache.set(dataUri, audio)
  }
  return audio
}

function playHtmlAudioFallback(
  dataUri: string,
  options: PlaySoundOptions,
): SoundPlayback {
  const audio = getReusableAudioElement(dataUri)
  if (!audio) {
    return { stop: () => {} }
  }
  const token = Symbol('audio-play')
  activeAudioToken.set(audio, token)
  try {
    audio.pause()
    audio.currentTime = 0
    audio.muted = false
    audio.volume = Math.min(1, Math.max(0, options.volume ?? 1))
    ;(audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch =
      false
    audio.playbackRate = options.playbackRate ?? 1
    audio.onended = () => {
      if (activeAudioToken.get(audio) === token) {
        options.onEnd?.()
      }
    }
    void audio.play()?.catch(() => {})
    return {
      stop: () => {
        if (activeAudioToken.get(audio) !== token) return
        try {
          audio.pause()
          audio.currentTime = 0
        } catch {
          // Ignore stop errors.
        }
      },
    }
  } catch {
    return { stop: () => {} }
  }
}

function startBufferNode(
  ctx: AudioContext,
  buffer: AudioBuffer,
  options: PlaySoundOptions,
  justWoke = false,
): SoundPlayback {
  const { volume = 1, playbackRate = 1, onEnd } = options
  const source = ctx.createBufferSource()
  const gain = ctx.createGain()

  source.buffer = buffer
  source.playbackRate.value = playbackRate
  gain.gain.value = Math.min(1, Math.max(0, volume))

  source.connect(gain)
  gain.connect(ctx.destination)

  source.onended = () => {
    onEnd?.()
  }

  const nowMs =
    typeof performance !== 'undefined' ? performance.now() : Date.now()
  const isCold =
    justWoke ||
    (contextRunningSinceMs > 0 &&
      nowMs - contextRunningSinceMs < WARM_CONTEXT_WINDOW_MS)
  const startAt =
    isCold && typeof ctx.currentTime === 'number'
      ? ctx.currentTime + COLD_WAKEUP_LEAD_IN_S
      : 0
  source.start(startAt)

  return {
    stop: () => {
      try {
        source.stop()
      } catch {
        // No-op if already stopped.
      }
    },
  }
}

export function playSound(
  dataUri: string,
  options: PlaySoundOptions = {},
): Promise<SoundPlayback> {
  if (!hasWebAudioSupport()) {
    if (options.requireRunning) return Promise.resolve({ stop: () => {} })
    return Promise.resolve(playHtmlAudioFallback(dataUri, options))
  }

  try {
    const ctx = getAudioContext()
    const cached = bufferCache.get(dataUri)

    // Fast synchronous path: zero awaits or microtasks once unlocked and cached.
    if (ctx.state === 'running' && cached) {
      return Promise.resolve(startBufferNode(ctx, cached, options, false))
    }

    if (ctx.state !== 'running') {
      contextRunningSinceMs = 0
      const resumePromise = ctx.resume().catch(() => {})
      if (options.requireRunning) {
        return Promise.resolve({ stop: () => {} })
      }

      const decodePromise = decodeAudioData(dataUri)
      return (async () => {
        await Promise.race([
          resumePromise,
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, 400)
          }),
        ])
        if (ctx.state !== 'running') {
          void decodePromise.catch(() => {})
          // Discard stalled/zombie Safari AudioContext so the next user gesture
          // creates a fresh running context instead of staying permanently silent.
          discardStalledAudioContext(ctx)
          return playHtmlAudioFallback(dataUri, options)
        }
        markContextRunning(ctx)
        try {
          const buffer = await decodePromise
          return startBufferNode(ctx, buffer, options, true)
        } catch {
          return playHtmlAudioFallback(dataUri, options)
        }
      })()
    }

    return decodeAudioData(dataUri)
      .then((buffer) => startBufferNode(ctx, buffer, options, false))
      .catch(() => playHtmlAudioFallback(dataUri, options))
  } catch (error) {
    return Promise.reject(error)
  }
}

/** Test-only helper to reset singleton Web Audio state between unit tests. */
export function __resetSoundEngineForTests(): void {
  audioContext = null
  decodeContext = null
  contextRunningSinceMs = 0
  bufferCache.clear()
  pendingDecodes.clear()
  registeredPreloadUris.clear()
  reusableAudioCache.clear()
  unlockListenersInstalled = false
  hasPlayedSilentUnlock = false
}
