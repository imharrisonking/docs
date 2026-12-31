import { getAudioContext, hasWebAudioSupport } from '~/lib/sound-engine'

export type ClickWheelPreset = 'iphone' | 'ipod' | 'soft'

export interface ClickWheelTickOptions {
  /** Acoustic profile: classic iOS picker (`iphone`), classic iPod piezo (`ipod`), or softer detent (`soft`). */
  preset?: ClickWheelPreset
  /** Output volume in `[0, 1]`. Default: `0.35`. */
  volume?: number
  /** Emphasize a heavier major detent (e.g. section heading on a ruler). Default: `false`. */
  major?: boolean
  /** Pitch multiplier (`> 0`). Default: `1`. */
  pitch?: number
  /** Optional scrub/spin velocity in `[0, 1]` for subtle dynamic pitch & crispness lift. Default: `0`. */
  velocity?: number
  /** Organic micro-variation ratio (`0` = deterministic, `0.025` = ±2.5%). Default: `0.025`. */
  jitter?: number
}

interface PresetProfile {
  /** High-pass cutoff (Hz) to keep rapid scrubbing free of low-end mud. */
  highpassHz: number
  /** Body knock oscillator waveform. */
  bodyWave: OscillatorType
  /** Body knock start frequency (Hz). */
  bodyStartHz: number
  /** Body knock end frequency (Hz). */
  bodyEndHz: number
  /** Pitch drop time for body knock (seconds). */
  bodyPitchDecayS: number
  /** Amplitude decay for body knock (seconds). */
  bodyDecayS: number
  /** Relative gain of body knock (normalized around 0..1 peak). */
  bodyGain: number
  /** Subtle secondary casing overtone start/end (Hz) & gain (`0` disables). */
  overtoneStartHz: number
  overtoneEndHz: number
  overtoneDecayS: number
  overtoneGain: number
  /** Bandpass-filtered mechanical snap noise parameters. */
  snapFreqHz: number
  snapQ: number
  snapDecayS: number
  snapGain: number
}

export const CLICK_WHEEL_PRESETS: Record<ClickWheelPreset, PresetProfile> = {
  /**
   * Classic iPhone `UIPickerView` detent ("tok"):
   * dry, woody-plastic micro-knock (~9ms) with a crisp 2.9kHz pawl transient.
   */
  iphone: {
    highpassHz: 280,
    bodyWave: 'triangle',
    bodyStartHz: 1320,
    bodyEndHz: 420,
    bodyPitchDecayS: 0.0042,
    bodyDecayS: 0.0085,
    bodyGain: 0.72,
    overtoneStartHz: 2450,
    overtoneEndHz: 980,
    overtoneDecayS: 0.0048,
    overtoneGain: 0.22,
    snapFreqHz: 2900,
    snapQ: 2.1,
    snapDecayS: 0.0038,
    snapGain: 0.52,
  },
  /**
   * Classic iPod Click Wheel piezo click ("tik"):
   * tighter, brighter 5ms piezo impulse with high-frequency snap.
   */
  ipod: {
    highpassHz: 680,
    bodyWave: 'sine',
    bodyStartHz: 2750,
    bodyEndHz: 1350,
    bodyPitchDecayS: 0.0022,
    bodyDecayS: 0.0048,
    bodyGain: 0.58,
    overtoneStartHz: 4200,
    overtoneEndHz: 2400,
    overtoneDecayS: 0.0028,
    overtoneGain: 0.18,
    snapFreqHz: 4100,
    snapQ: 2.8,
    snapDecayS: 0.0028,
    snapGain: 0.65,
  },
  /**
   * Soft matte vernier detent:
   * rounder, lower-transient tick for quiet reading interfaces.
   */
  soft: {
    highpassHz: 220,
    bodyWave: 'sine',
    bodyStartHz: 980,
    bodyEndHz: 340,
    bodyPitchDecayS: 0.005,
    bodyDecayS: 0.0095,
    bodyGain: 0.68,
    overtoneStartHz: 1850,
    overtoneEndHz: 820,
    overtoneDecayS: 0.0045,
    overtoneGain: 0.14,
    snapFreqHz: 2100,
    snapQ: 1.6,
    snapDecayS: 0.0042,
    snapGain: 0.34,
  },
}

const NOISE_BUFFER_SECONDS = 0.06
const NOISE_SLICE_SECONDS = 0.015
const MIN_EXP_GAIN = 0.0001
const RESUME_FRESHNESS_MS = 80

const noiseBufferCache = new WeakMap<AudioContext, AudioBuffer>()

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const cached = noiseBufferCache.get(ctx)
  if (cached) return cached

  const sampleRate = ctx.sampleRate || 44100
  const frameCount = Math.max(1, Math.floor(sampleRate * NOISE_BUFFER_SECONDS))
  const buffer = ctx.createBuffer(1, frameCount, sampleRate)
  const channel = buffer.getChannelData(0)

  for (let i = 0; i < frameCount; i++) {
    channel[i] = Math.random() * 2 - 1
  }

  noiseBufferCache.set(ctx, buffer)
  return buffer
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function scheduleClickWheelTick(
  ctx: AudioContext,
  options: ClickWheelTickOptions,
): void {
  const presetKey = options.preset ?? 'iphone'
  const profile = CLICK_WHEEL_PRESETS[presetKey] ?? CLICK_WHEEL_PRESETS.iphone
  const volume = clamp(options.volume ?? 0.35, 0, 1)
  if (volume <= 0) return

  const major = Boolean(options.major)
  const velocity = clamp(options.velocity ?? 0, 0, 1)
  const jitter = clamp(options.jitter ?? 0.025, 0, 0.2)
  const basePitch = Math.max(0.25, options.pitch ?? 1)

  const pitchJitter = 1 + (Math.random() * 2 - 1) * jitter
  const gainJitter = 1 + (Math.random() * 2 - 1) * (jitter * 0.8)

  // Faster scrubbing lifts pitch subtly (+8%) and tightens decay slightly, like iOS pickers.
  const velocityPitch = 1 + velocity * 0.08
  const velocityGain = 1 + velocity * 0.12
  // Major detents feel slightly fuller/heavier in the body with a slightly crisper snap.
  const bodyPitchScale = basePitch * velocityPitch * pitchJitter * (major ? 0.94 : 1)
  const snapPitchScale = basePitch * velocityPitch * pitchJitter * (major ? 1.08 : 1)
  const majorGainScale = major ? 1.22 : 1

  const now = ctx.currentTime
  const masterLevel = clamp(volume * majorGainScale * velocityGain * gainJitter, 0, 1)

  const highpass = ctx.createBiquadFilter()
  highpass.type = 'highpass'
  highpass.frequency.setValueAtTime(profile.highpassHz, now)
  highpass.Q.setValueAtTime(0.707, now)

  const masterGain = ctx.createGain()
  masterGain.gain.setValueAtTime(masterLevel, now)

  highpass.connect(masterGain)
  masterGain.connect(ctx.destination)

  // 1. Damped physical knock body (rapid downward pitch sweep = percussive "tok", not tonal beep)
  const bodyOsc = ctx.createOscillator()
  const bodyGain = ctx.createGain()
  bodyOsc.type = profile.bodyWave
  bodyOsc.frequency.setValueAtTime(
    Math.max(40, profile.bodyStartHz * bodyPitchScale),
    now,
  )
  bodyOsc.frequency.exponentialRampToValueAtTime(
    Math.max(40, profile.bodyEndHz * bodyPitchScale),
    now + profile.bodyPitchDecayS,
  )
  bodyGain.gain.setValueAtTime(MIN_EXP_GAIN, now)
  bodyGain.gain.linearRampToValueAtTime(profile.bodyGain, now + 0.00035)
  bodyGain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, now + profile.bodyDecayS)

  bodyOsc.connect(bodyGain)
  bodyGain.connect(highpass)

  const bodyStopAt = now + profile.bodyDecayS + 0.002
  bodyOsc.start(now)
  bodyOsc.stop(bodyStopAt)

  // 2. Subtle hollow plastic/casing overtone mode
  let overtoneOsc: OscillatorNode | null = null
  let overtoneGainNode: GainNode | null = null
  if (profile.overtoneGain > 0) {
    overtoneOsc = ctx.createOscillator()
    overtoneGainNode = ctx.createGain()
    overtoneOsc.type = 'sine'
    overtoneOsc.frequency.setValueAtTime(
      Math.max(40, profile.overtoneStartHz * snapPitchScale),
      now,
    )
    overtoneOsc.frequency.exponentialRampToValueAtTime(
      Math.max(40, profile.overtoneEndHz * snapPitchScale),
      now + profile.overtoneDecayS,
    )
    overtoneGainNode.gain.setValueAtTime(MIN_EXP_GAIN, now)
    overtoneGainNode.gain.linearRampToValueAtTime(
      profile.overtoneGain,
      now + 0.0003,
    )
    overtoneGainNode.gain.exponentialRampToValueAtTime(
      MIN_EXP_GAIN,
      now + profile.overtoneDecayS,
    )
    overtoneOsc.connect(overtoneGainNode)
    overtoneGainNode.connect(highpass)
    overtoneOsc.start(now)
    overtoneOsc.stop(now + profile.overtoneDecayS + 0.002)
  }

  // 3. Crisp mechanical pawl snap (randomized grain slice of bandpass-filtered noise)
  const noiseBuffer = getNoiseBuffer(ctx)
  const noiseSource = ctx.createBufferSource()
  noiseSource.buffer = noiseBuffer

  const snapFilter = ctx.createBiquadFilter()
  snapFilter.type = 'bandpass'
  snapFilter.frequency.setValueAtTime(
    Math.min(18000, Math.max(200, profile.snapFreqHz * snapPitchScale)),
    now,
  )
  snapFilter.Q.setValueAtTime(profile.snapQ, now)

  const snapGain = ctx.createGain()
  snapGain.gain.setValueAtTime(MIN_EXP_GAIN, now)
  snapGain.gain.linearRampToValueAtTime(profile.snapGain, now + 0.00025)
  snapGain.gain.exponentialRampToValueAtTime(
    MIN_EXP_GAIN,
    now + profile.snapDecayS,
  )

  noiseSource.connect(snapFilter)
  snapFilter.connect(snapGain)
  snapGain.connect(highpass)

  const maxOffset = Math.max(0, noiseBuffer.duration - NOISE_SLICE_SECONDS)
  const randomOffset = maxOffset > 0 ? Math.random() * maxOffset : 0
  const snapDuration = Math.min(NOISE_SLICE_SECONDS, profile.snapDecayS + 0.003)

  noiseSource.start(now, randomOffset, snapDuration)

  // Clean up nodes once the longest envelope finishes.
  bodyOsc.onended = () => {
    try {
      bodyOsc.disconnect()
      bodyGain.disconnect()
      overtoneOsc?.disconnect()
      overtoneGainNode?.disconnect()
      noiseSource.disconnect()
      snapFilter.disconnect()
      snapGain.disconnect()
      highpass.disconnect()
      masterGain.disconnect()
    } catch {
      // Ignore already-disconnected nodes.
    }
  }
}

/**
 * Synthesizes and plays a single classic iPhone picker / iPod click-wheel detent tick
 * directly via the shared Web Audio API `AudioContext` (zero audio files, zero decode lag).
 */
export function playClickWheelTick(options: ClickWheelTickOptions = {}): void {
  if (!hasWebAudioSupport()) {
    return
  }
  if ((options.volume ?? 0.35) <= 0) return

  try {
    const ctx = getAudioContext()
    if (ctx.state === 'running') {
      scheduleClickWheelTick(ctx, options)
      return
    }

    if (ctx.state !== 'closed') {
      const triggeredAt =
        typeof performance !== 'undefined' ? performance.now() : Date.now()
      void ctx
        .resume()
        .then(() => {
          const nowMs =
            typeof performance !== 'undefined' ? performance.now() : Date.now()
          // Drop stale pre-gesture hover ticks so the first click never bursts queued audio.
          if (ctx.state === 'running' && nowMs - triggeredAt <= RESUME_FRESHNESS_MS) {
            scheduleClickWheelTick(ctx, options)
          }
        })
        .catch(() => {
          // Silently ignore autoplay-restricted contexts.
        })
    }
  } catch {
    // Silently ignore Web Audio errors in restricted environments.
  }
}
