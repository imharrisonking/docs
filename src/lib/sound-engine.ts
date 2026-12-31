type AudioContextCtor = typeof AudioContext

let audioContext: AudioContext | null = null
const bufferCache = new Map<string, AudioBuffer>()
const pendingDecodes = new Map<string, Promise<AudioBuffer>>()
const registeredPreloadUris = new Set<string>()
let unlockListenersInstalled = false
let hasPlayedSilentUnlock = false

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

export function hasWebAudioSupport(): boolean {
  return getAudioContextCtor() !== null
}

export function getAudioContext(): AudioContext {
  if (!audioContext || audioContext.state === 'closed') {
    const Ctor = getAudioContextCtor()
    if (!Ctor) {
      throw new Error('Web Audio API is not available in this environment.')
    }
    audioContext = new Ctor()
    hasPlayedSilentUnlock = false
  }
  return audioContext
}

export async function decodeAudioData(dataUri: string): Promise<AudioBuffer> {
  const cached = bufferCache.get(dataUri)
  if (cached) return cached

  const pending = pendingDecodes.get(dataUri)
  if (pending) return pending

  const promise = (async () => {
    const ctx = getAudioContext()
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
    }
  } catch {
    // Ignore restricted environments.
  }
}

/**
 * Synchronously unlocks Web Audio inside a real user gesture (`pointerdown`,
 * `mousedown`, `mouseup`, `touchstart`, `touchend`, `keydown`, `click`) and
 * pre-decodes all registered UI sounds so subsequent clicks (and async
 * clipboard handlers) play with 0ms latency across Chrome, Safari, and Firefox.
 */
export function unlockAudioEngine(): void {
  if (!hasWebAudioSupport()) return
  try {
    const ctx = getAudioContext()
    if (ctx.state !== 'running') {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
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

  // If the context is already running from an earlier navigation, pre-decode right away.
  if (audioContext && audioContext.state === 'running') {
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

  const options: AddEventListenerOptions = { capture: true, passive: true }
  window.addEventListener('pointerdown', onUserGesture, options)
  window.addEventListener('mousedown', onUserGesture, options)
  window.addEventListener('mouseup', onUserGesture, options)
  window.addEventListener('touchstart', onUserGesture, options)
  window.addEventListener('touchend', onUserGesture, options)
  window.addEventListener('keydown', onUserGesture, options)
  window.addEventListener('click', onUserGesture, options)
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

function playHtmlAudioFallback(
  dataUri: string,
  options: PlaySoundOptions,
): SoundPlayback {
  if (typeof Audio === 'undefined') {
    return { stop: () => {} }
  }
  try {
    const audio = new Audio(dataUri)
    audio.volume = Math.min(1, Math.max(0, options.volume ?? 1))
    if (options.playbackRate && options.playbackRate !== 1) {
      ;(audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch =
        false
      audio.playbackRate = options.playbackRate
    }
    audio.onended = () => {
      options.onEnd?.()
    }
    void audio.play()?.catch(() => {})
    return {
      stop: () => {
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

  source.start(0)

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
      return Promise.resolve(startBufferNode(ctx, cached, options))
    }

    if (ctx.state !== 'running') {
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
          return playHtmlAudioFallback(dataUri, options)
        }
        try {
          const buffer = await decodePromise
          return startBufferNode(ctx, buffer, options)
        } catch {
          return playHtmlAudioFallback(dataUri, options)
        }
      })()
    }

    return decodeAudioData(dataUri)
      .then((buffer) => startBufferNode(ctx, buffer, options))
      .catch(() => playHtmlAudioFallback(dataUri, options))
  } catch (error) {
    return Promise.reject(error)
  }
}

/** Test-only helper to reset singleton Web Audio state between unit tests. */
export function __resetSoundEngineForTests(): void {
  audioContext = null
  bufferCache.clear()
  pendingDecodes.clear()
  registeredPreloadUris.clear()
  unlockListenersInstalled = false
  hasPlayedSilentUnlock = false
}
