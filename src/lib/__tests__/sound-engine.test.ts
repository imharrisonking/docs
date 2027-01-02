import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __resetSoundEngineForTests,
  decodeAudioData,
  installAudioUnlock,
  playSound,
  unlockAudioEngine,
} from '~/lib/sound-engine'
import { clickSoftSound } from '~/sounds/click-soft'

const TINY_WAV_URI = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEA'

class FakeAudioContext {
  state: AudioContextState = 'suspended'
  currentTime = 1.25
  destination = {} as AudioDestinationNode
  resumeCalls = 0
  decodeCalls = 0
  closeCalls = 0
  startedBuffers: Array<{
    buffer: AudioBuffer
    volume?: number
    startWhen?: number
  }> = []
  allowResume = true

  resume = vi.fn(async () => {
    this.resumeCalls += 1
    if (this.allowResume) {
      this.state = 'running'
    } else {
      await new Promise(() => {})
    }
  })

  close = vi.fn(async () => {
    this.closeCalls += 1
    this.state = 'closed'
  })

  createBuffer = vi.fn(
    (channels: number, length: number, sampleRate: number) =>
      ({
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
      }) as AudioBuffer,
  )

  createBufferSource = vi.fn(() => {
    let connectedGain: { gain: { value: number } } | null = null
    const source = {
      buffer: null as AudioBuffer | null,
      playbackRate: { value: 1 },
      onended: null as (() => void) | null,
      connect: vi.fn((node: unknown) => {
        if (node && typeof node === 'object' && 'gain' in node) {
          connectedGain = node as { gain: { value: number } }
        }
      }),
      start: vi.fn((when?: number) => {
        if (source.buffer) {
          this.startedBuffers.push({
            buffer: source.buffer,
            volume: connectedGain?.gain.value,
            startWhen: when,
          })
        }
      }),
      stop: vi.fn(),
    }
    return source as unknown as AudioBufferSourceNode
  })

  createGain = vi.fn(
    () =>
      ({
        gain: { value: 1 },
        connect: vi.fn(),
      }) as unknown as GainNode,
  )

  decodeAudioData = vi.fn(async () => {
    this.decodeCalls += 1
    return { duration: 0.02, length: 882 } as AudioBuffer
  })
}

describe('sound-engine', () => {
  let fakeCtx: FakeAudioContext

  beforeEach(() => {
    __resetSoundEngineForTests()
    fakeCtx = new FakeAudioContext()
    const FakeCtor = function () {
      return fakeCtx
    } as unknown as typeof AudioContext
    vi.stubGlobal('window', {
      AudioContext: FakeCtor,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    __resetSoundEngineForTests()
  })

  it('skips passive hover sounds (requireRunning) while AudioContext is suspended', async () => {
    fakeCtx.allowResume = false
    const playback = await playSound(TINY_WAV_URI, {
      volume: 0.3,
      requireRunning: true,
    })
    expect(playback).toBeDefined()
    expect(fakeCtx.startedBuffers).toHaveLength(0)
  })

  it('plays synchronously on the fast path once unlocked and decoded', async () => {
    unlockAudioEngine()
    await decodeAudioData(TINY_WAV_URI)
    const beforeCount = fakeCtx.startedBuffers.length

    // Call playSound WITHOUT awaiting; fast path must start synchronously.
    void playSound(TINY_WAV_URI, { volume: 0.42 })
    expect(fakeCtx.startedBuffers).toHaveLength(beforeCount + 1)
    expect(fakeCtx.startedBuffers.at(-1)?.volume).toBeCloseTo(0.42)
  })

  it('deduplicates concurrent decodeAudioData calls for the same URI', async () => {
    const [a, b] = await Promise.all([
      decodeAudioData(TINY_WAV_URI),
      decodeAudioData(TINY_WAV_URI),
    ])
    expect(a).toBe(b)
    expect(fakeCtx.decodeCalls).toBe(1)
  })

  it('returns a rejected Promise instead of throwing synchronously if AudioContext creation fails', async () => {
    const ThrowingCtor = function () {
      throw new Error('AudioContext blocked')
    } as unknown as typeof AudioContext
    vi.stubGlobal('window', {
      AudioContext: ThrowingCtor,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })

    const promise = playSound(TINY_WAV_URI, { volume: 0.3 })
    await expect(promise).rejects.toThrow('AudioContext blocked')
  })

  it('falls back to HTMLAudioElement with ownership tokens so older stops cannot silence newer plays', async () => {
    const plays: Array<{
      src: string
      volume: number
      playbackRate: number
    }> = []
    const pauseMock = vi.fn()
    const created: FakeAudio[] = []

    class FakeAudio {
      src: string
      preload = ''
      muted = false
      volume = 1
      playbackRate = 1
      currentTime = 0
      onended: (() => void) | null = null
      pause = pauseMock
      constructor(src: string) {
        this.src = src
        created.push(this)
      }
      play = vi.fn(() => {
        plays.push({
          src: this.src,
          volume: this.volume,
          playbackRate: this.playbackRate,
        })
        return Promise.resolve()
      })
    }
    vi.stubGlobal('Audio', FakeAudio)

    fakeCtx.decodeAudioData.mockRejectedValue(new Error('EncodingError'))
    installAudioUnlock([TINY_WAV_URI])
    unlockAudioEngine()

    // Ensure gesture unlock does not eagerly fire HTMLAudioElement.play()
    expect(plays).toHaveLength(0)

    const first = await playSound(TINY_WAV_URI, {
      volume: 0.4,
      playbackRate: 1.0,
    })
    const second = await playSound(TINY_WAV_URI, {
      volume: 0.6,
      playbackRate: 1.34,
    })

    expect(created).toHaveLength(1)
    expect(plays).toEqual([
      { src: TINY_WAV_URI, volume: 0.4, playbackRate: 1.0 },
      { src: TINY_WAV_URI, volume: 0.6, playbackRate: 1.34 },
    ])

    pauseMock.mockClear()
    // Stopping the stale handle must NOT pause the newer playback on the shared element.
    first.stop()
    expect(pauseMock).not.toHaveBeenCalled()

    // Stopping the active handle DOES pause it.
    second.stop()
    expect(pauseMock).toHaveBeenCalledTimes(1)
  })

  it('pre-decodes registered sounds via OfflineAudioContext without creating a live AudioContext', async () => {
    const offlineDecode = vi.fn(async () => ({ duration: 0.03, length: 1200 }) as AudioBuffer)
    class FakeOfflineAudioContext {
      decodeAudioData = offlineDecode
    }
    vi.stubGlobal('window', {
      AudioContext: function () {
        return fakeCtx
      } as unknown as typeof AudioContext,
      OfflineAudioContext:
        FakeOfflineAudioContext as unknown as typeof OfflineAudioContext,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })

    installAudioUnlock([TINY_WAV_URI])
    await Promise.resolve()
    await Promise.resolve()

    expect(offlineDecode).toHaveBeenCalledTimes(1)
    expect(fakeCtx.decodeCalls).toBe(0)
  })

  it('applies a 25 ms cold-wakeup lead-in when starting right after resuming a suspended context', async () => {
    await playSound(TINY_WAV_URI, { volume: 0.5 })
    const played = fakeCtx.startedBuffers.at(-1)
    expect(played?.startWhen).toBeCloseTo(1.275)
  })

  it('discards a stalled AudioContext after resume timeout so the next gesture gets a fresh context', async () => {
    vi.useFakeTimers()
    try {
      const contexts: FakeAudioContext[] = []
      vi.stubGlobal('window', {
        AudioContext: function () {
          const ctx = new FakeAudioContext()
          ctx.allowResume = contexts.length > 0
          contexts.push(ctx)
          return ctx
        } as unknown as typeof AudioContext,
        setTimeout: globalThis.setTimeout.bind(globalThis),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })

      const firstPromise = playSound(TINY_WAV_URI, { volume: 0.5 })
      await vi.advanceTimersByTimeAsync(450)
      await firstPromise

      expect(contexts).toHaveLength(1)
      expect(contexts[0]!.closeCalls).toBe(1)

      // Next click must allocate a fresh AudioContext and succeed.
      await playSound(TINY_WAV_URI, { volume: 0.5 })
      expect(contexts).toHaveLength(2)
      expect(contexts[1]!.startedBuffers).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stores valid RIFF and data chunk sizes in click-soft.ts WAV header', () => {
    const base64 = clickSoftSound.dataUri.split(',')[1]
    expect(base64).toBeTruthy()
    const bytes = Buffer.from(base64!, 'base64')
    expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF')
    expect(bytes.subarray(8, 12).toString('ascii')).toBe('WAVE')

    const riffSize = bytes.readUInt32LE(4)
    expect(riffSize).toBe(bytes.length - 8)
    expect(riffSize).not.toBe(0xffffffff)

    const dataIdx = bytes.indexOf(Buffer.from('data'))
    expect(dataIdx).toBeGreaterThan(12)
    const dataSize = bytes.readUInt32LE(dataIdx + 4)
    expect(dataSize).toBe(bytes.length - (dataIdx + 8))
    expect(dataSize).not.toBe(0xffffffff)
  })
})
