import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CLICK_WHEEL_PRESETS,
  playClickWheelTick,
  type ClickWheelPreset,
} from '~/sounds/click-wheel'

function createMockAudioContext(state: AudioContextState = 'running') {
  const oscillators: Array<{
    type: OscillatorType
    started: boolean
    stopped: boolean
    onended: (() => void) | null
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  const bufferSources: Array<{
    started: boolean
    buffer: AudioBuffer | null
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  const filters: Array<{
    type: BiquadFilterType
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  const gains: Array<{
    disconnect: ReturnType<typeof vi.fn>
  }> = []

  const makeParam = () => ({
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  })

  const ctx = {
    state,
    currentTime: 1.5,
    sampleRate: 48000,
    destination: {},
    resume: vi.fn(async () => {
      ctx.state = 'running'
    }),
    createBuffer: vi.fn((channels: number, length: number, sampleRate: number) => {
      const data = new Float32Array(length)
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: () => data,
      } as unknown as AudioBuffer
    }),
    createOscillator: vi.fn(() => {
      const osc = {
        type: 'sine' as OscillatorType,
        frequency: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(() => {
          osc.started = true
        }),
        stop: vi.fn(() => {
          osc.stopped = true
        }),
        started: false,
        stopped: false,
        onended: null as (() => void) | null,
      }
      oscillators.push(osc)
      return osc
    }),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null as AudioBuffer | null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(() => {
          src.started = true
        }),
        started: false,
      }
      bufferSources.push(src)
      return src
    }),
    createBiquadFilter: vi.fn(() => {
      const filter = {
        type: 'lowpass' as BiquadFilterType,
        frequency: makeParam(),
        Q: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
      }
      filters.push(filter)
      return filter
    }),
    createGain: vi.fn(() => {
      const gain = {
        gain: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
      }
      gains.push(gain)
      return gain
    }),
  }

  return { ctx, oscillators, bufferSources, filters, gains }
}

describe('click-wheel sound synthesizer', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
    vi.unstubAllGlobals()
  })

  it('no-ops safely in SSR environments without window or AudioContext', () => {
    expect(() => playClickWheelTick()).not.toThrow()
  })

  it('synthesizes knock body, casing overtone, and filtered noise snap across all presets once AudioContext is running', async () => {
    const mock = createMockAudioContext('running')
    const AudioContextCtor = vi.fn(function () {
      return mock.ctx
    })
    vi.stubGlobal('window', {})
    vi.stubGlobal('AudioContext', AudioContextCtor)

    const { getAudioContext } = await import('~/lib/sound-engine')
    getAudioContext()

    const { playClickWheelTick: play } = await import('~/sounds/click-wheel')

    for (const preset of Object.keys(CLICK_WHEEL_PRESETS) as ClickWheelPreset[]) {
      play({ preset, volume: 0.3, major: preset === 'iphone' })
    }

    // 3 ticks * (1 body osc + 1 overtone osc) = 6 oscillators, 3 noise bursts
    expect(mock.oscillators).toHaveLength(6)
    expect(mock.bufferSources).toHaveLength(3)
    expect(mock.ctx.createBuffer).toHaveBeenCalledTimes(1) // noise buffer cached per AudioContext
    expect(mock.oscillators.every((osc) => osc.started && osc.stopped)).toBe(true)
    expect(mock.bufferSources.every((src) => src.started && src.buffer !== null)).toBe(true)

    // Triggering onended cleans up graph connections
    const firstBodyOsc = mock.oscillators[0]!
    expect(firstBodyOsc.onended).toBeTypeOf('function')
    firstBodyOsc.onended?.()
    expect(firstBodyOsc.disconnect).toHaveBeenCalled()
  })

  it('skips scheduling when volume is 0', async () => {
    const mock = createMockAudioContext('running')
    vi.stubGlobal('window', {})
    vi.stubGlobal(
      'AudioContext',
      vi.fn(function () {
        return mock.ctx
      }),
    )

    const { getAudioContext } = await import('~/lib/sound-engine')
    getAudioContext()

    const { playClickWheelTick: play } = await import('~/sounds/click-wheel')
    play({ volume: 0 })

    expect(mock.oscillators).toHaveLength(0)
    expect(mock.bufferSources).toHaveLength(0)
  })

  it('does not instantiate or resume a pre-gesture AudioContext on passive hover', async () => {
    const mock = createMockAudioContext('suspended')
    const AudioContextCtor = vi.fn(function () {
      return mock.ctx
    })
    vi.stubGlobal('window', {})
    vi.stubGlobal('AudioContext', AudioContextCtor)

    const { playClickWheelTick: play } = await import('~/sounds/click-wheel')
    play({ volume: 0.25 })

    expect(AudioContextCtor).not.toHaveBeenCalled()
    expect(mock.ctx.resume).not.toHaveBeenCalled()
    expect(mock.oscillators).toHaveLength(0)
    expect(mock.bufferSources).toHaveLength(0)
  })
})
