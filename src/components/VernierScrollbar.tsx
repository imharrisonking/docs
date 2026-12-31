import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { ScrollProgress } from '~/components/ui/scroll-progress'
import { cn } from '~/lib/utils'

export interface VernierSection {
  /** Target element id (without '#') to scroll to and track. */
  id: string
  /** Label displayed when the ruler is hovered (rendered uppercase in mono). */
  label: string
  /** Heading depth: 2 renders a 16px major tick; 3 renders a 12px minor tick. */
  level?: 2 | 3
}

export interface VernierScrollbarProps {
  /** Ordered list of sections along the document. */
  sections: VernierSection[]
  /** Optional scroll container element; defaults to window scroll. */
  scrollContainer?: HTMLElement | null
  /** Minimum spacing in px between discrete ticks (default: 7, up to 101 ticks). */
  tickStepPx?: number
  /** Stagger delay in ms between consecutive section labels on hover-in (default: 20, capped at 140ms). */
  staggerMs?: number
  /** Hide the ruler (e.g. when a glossary tooltip or focus mode is active). */
  hidden?: boolean
  /** Optional click callback before smooth-scrolling to a section. */
  onSelectSection?: (section: VernierSection) => void
  /** Optional clicker-wheel tick callback when hovering or scrubbing across ticks (`isMajor` = section tick). */
  onHoverTick?: (isMajor: boolean) => void
  /** Extra classes on the fixed desktop rail container. */
  className?: string
  /** Optional theme token overrides. */
  style?: CSSProperties
}

interface SectionBinding {
  section: VernierSection
  tickIndex: number
  targetScrollTop: number
}

const MIN_LABEL_GAP_PX = 22
const RAIL_PAD_PX = 8
const SCROLL_OFFSET_PX = 76
const MAX_TICKS = 101
const MIN_TICKS = 21

function spreadLabelPositions(
  rawPositions: number[],
  railHeight: number,
  minGap = MIN_LABEL_GAP_PX,
): number[] {
  if (rawPositions.length <= 1 || railHeight <= 0) return rawPositions
  const topBound = RAIL_PAD_PX
  const bottomBound = Math.max(topBound, railHeight - RAIL_PAD_PX)
  const effectiveGap = Math.min(
    minGap,
    Math.max(
      14,
      Math.floor(
        (bottomBound - topBound) / Math.max(1, rawPositions.length - 1),
      ),
    ),
  )
  const spaced = [...rawPositions]

  spaced[0] = Math.max(topBound, Math.min(bottomBound, spaced[0] ?? topBound))
  for (let i = 1; i < spaced.length; i++) {
    spaced[i] = Math.max(spaced[i] ?? 0, spaced[i - 1]! + effectiveGap)
  }

  if (spaced[spaced.length - 1]! > bottomBound) {
    spaced[spaced.length - 1] = bottomBound
    for (let i = spaced.length - 2; i >= 0; i--) {
      spaced[i] = Math.min(spaced[i]!, spaced[i + 1]! - effectiveGap)
    }
    if (spaced[0]! < topBound) {
      spaced[0] = topBound
      for (let i = 1; i < spaced.length; i++) {
        spaced[i] = Math.max(spaced[i]!, spaced[i - 1]! + effectiveGap)
      }
    }
  }

  return spaced
}

/**
 * Discrete-tick Vernier scrollbar inspired by Making Software:
 *
 * - Renders a single unified column of discrete horizontal ticks (up to 101,
 *   ~0.01 per tick) with NO separate floating overlay line.
 * - As you scroll, the active tick itself animates to `--primary` (cobalt in
 *   light mode, amber in dark mode) and extends to 16px; ticks above fade
 *   lighter (already read) while ticks below stay medium grey (unread).
 * - Each heading maps directly to its own tick index, so selecting any section
 *   lands the active accent tick directly on that section's line (0px offset).
 * - Hovering or dragging across individual ticks animates each tick to 16px
 *   high-contrast and triggers a clicker-wheel detent sound (`onHoverTick`).
 * - Mobile & tablet (`< xl`) use the spring `ScrollProgress` bar from `../portfolio`.
 */
export function VernierScrollbar({
  sections,
  scrollContainer = null,
  tickStepPx = 7,
  staggerMs = 20,
  hidden = false,
  onSelectSection,
  onHoverTick,
  className = '',
  style,
}: VernierScrollbarProps) {
  const railRef = useRef<HTMLDivElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const rafRef = useRef<number | null>(null)
  const settleTimerRef = useRef<number | null>(null)
  const draggingRef = useRef(false)
  const lastHoveredTickRef = useRef<number | null>(null)
  const tickCountRef = useRef(0)
  const sectionsRef = useRef(sections)
  sectionsRef.current = sections
  const sectionByTickRef = useRef<Map<number, SectionBinding>>(new Map())
  const sectionBindingsRef = useRef<SectionBinding[]>([])
  const pinnedSelectionRef = useRef<{
    sectionId: string
    tickIndex: number
    targetTop: number
    landed: boolean
    expiresAt: number
  } | null>(null)

  const [railHeight, setRailHeight] = useState(0)
  const [railHovered, setRailHovered] = useState(false)
  const [railFocused, setRailFocused] = useState(false)
  const [activeTickIndex, setActiveTickIndex] = useState(0)
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null)
  const [progressText, setProgressText] = useState('0.00')
  const [hoveredTickIndex, setHoveredTickIndex] = useState<number | null>(null)
  const [sectionBindings, setSectionBindings] = useState<SectionBinding[]>([])
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false)
  const mobileSheetRef = useRef<HTMLDivElement | null>(null)
  const mobileBtnRef = useRef<HTMLButtonElement | null>(null)

  const isRevealed = railHovered || railFocused

  const usableH = Math.max(1, railHeight - RAIL_PAD_PX * 2)
  const tickCount =
    railHeight > RAIL_PAD_PX * 2
      ? Math.min(
          MAX_TICKS,
          Math.max(MIN_TICKS, Math.floor(usableH / tickStepPx) + 1),
        )
      : 0

  tickCountRef.current = tickCount

  const yForTick = useCallback(
    (index: number) => {
      if (tickCount <= 1) return RAIL_PAD_PX
      return RAIL_PAD_PX + (index / (tickCount - 1)) * usableH
    },
    [tickCount, usableH],
  )

  const getScrollMetrics = useCallback(() => {
    if (scrollContainer) {
      return {
        scrollTop: scrollContainer.scrollTop,
        maxScroll: Math.max(
          0,
          scrollContainer.scrollHeight - scrollContainer.clientHeight,
        ),
        containerTop: scrollContainer.getBoundingClientRect().top,
      }
    }
    return {
      scrollTop: window.scrollY,
      maxScroll: Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      ),
      containerTop: 0,
    }
  }, [scrollContainer])

  // Update active discrete tick index, active section, and 0.00-1.00 readout via RAF.
  const syncScrollImmediate = useCallback(() => {
    const { scrollTop, maxScroll } = getScrollMetrics()
    const progress =
      maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0
    const count = tickCountRef.current
    const formatted = progress.toFixed(2)

    setProgressText((prev) => (prev === formatted ? prev : formatted))
    if (trackRef.current) {
      trackRef.current.setAttribute(
        'aria-valuenow',
        String(Math.round(progress * 100)),
      )
    }

    // Honor an explicitly clicked section binding while scrolling to or resting on it
    // (keeps the assigned thick tick & label in sync even for nudged/bottom-clamped headings).
    const pinned = pinnedSelectionRef.current
    if (pinned) {
      if (Math.abs(scrollTop - pinned.targetTop) <= 12) {
        pinned.landed = true
        if (settleTimerRef.current !== null) {
          window.clearTimeout(settleTimerRef.current)
          settleTimerRef.current = null
        }
        setActiveTickIndex((prev) =>
          prev === pinned.tickIndex ? prev : pinned.tickIndex,
        )
        setActiveSectionId((prev) =>
          prev === pinned.sectionId ? prev : pinned.sectionId,
        )
        return
      }
      if (pinned.landed && Math.abs(scrollTop - pinned.targetTop) > 16) {
        pinnedSelectionRef.current = null
      } else if (pinned.landed) {
        setActiveTickIndex((prev) =>
          prev === pinned.tickIndex ? prev : pinned.tickIndex,
        )
        setActiveSectionId((prev) =>
          prev === pinned.sectionId ? prev : pinned.sectionId,
        )
        return
      } else if (!pinned.landed && Date.now() < pinned.expiresAt) {
        const flyTick = count > 1 ? Math.round(progress * (count - 1)) : 0
        setActiveTickIndex((prev) => (prev === flyTick ? prev : flyTick))
        if (settleTimerRef.current !== null) {
          window.clearTimeout(settleTimerRef.current)
        }
        settleTimerRef.current = window.setTimeout(() => {
          settleTimerRef.current = null
          const currentPin = pinnedSelectionRef.current
          if (!currentPin || currentPin.landed) return
          const { scrollTop: settledTop } = getScrollMetrics()
          currentPin.landed = true
          currentPin.targetTop = settledTop
          setActiveTickIndex(currentPin.tickIndex)
          setActiveSectionId(currentPin.sectionId)
        }, 160)
        return
      } else if (!pinned.landed) {
        pinnedSelectionRef.current = null
      }
    }

    // Match an exact assigned section binding when resting near its scroll target,
    // otherwise fall back to continuous ratio -> discrete tick index.
    const bindings = sectionBindingsRef.current
    let matchedBinding: SectionBinding | null = null
    let bestDist = 12
    for (const b of bindings) {
      const dist = Math.abs(scrollTop - b.targetScrollTop)
      if (dist < bestDist) {
        bestDist = dist
        matchedBinding = b
      }
    }

    const nextTick = matchedBinding
      ? matchedBinding.tickIndex
      : count > 1
        ? Math.round(progress * (count - 1))
        : 0

    let nextSectionId: string | null =
      matchedBinding?.section.id ??
      sectionByTickRef.current.get(nextTick)?.section.id ??
      null

    // On mobile/tablet (< 1024px) the desktop rail is hidden (clientHeight === 0),
    // so track the active section directly from heading DOM positions.
    if (nextSectionId === null && sectionsRef.current.length > 0) {
      const { containerTop } = getScrollMetrics()
      let currentId: string | null = null
      for (const sec of sectionsRef.current) {
        const el = document.getElementById(sec.id)
        if (!el) continue
        const top = el.getBoundingClientRect().top - containerTop
        if (top <= SCROLL_OFFSET_PX + 24) {
          currentId = sec.id
        } else {
          break
        }
      }
      nextSectionId = currentId ?? sectionsRef.current[0]?.id ?? null
    }

    setActiveTickIndex((prev) => (prev === nextTick ? prev : nextTick))
    setActiveSectionId((prev) => (prev === nextSectionId ? prev : nextSectionId))
  }, [getScrollMetrics])

  // Measure rail height and bind every section to its own strictly ordered discrete tick index.
  useEffect(() => {
    const rail = railRef.current

    const measure = () => {
      if (rail) {
        const h = rail.clientHeight
        setRailHeight(h)

        if (h > RAIL_PAD_PX * 2) {
          const uH = Math.max(1, h - RAIL_PAD_PX * 2)
          const count = Math.min(
            MAX_TICKS,
            Math.max(MIN_TICKS, Math.floor(uH / tickStepPx) + 1),
          )
          tickCountRef.current = count

          const { scrollTop, maxScroll, containerTop } = getScrollMetrics()
          const measured = sections.map((section, idx) => {
            const el = document.getElementById(section.id)
            let targetScrollTop: number
            let ratio: number

            if (el) {
              const rawTarget =
                el.getBoundingClientRect().top -
                containerTop +
                scrollTop -
                SCROLL_OFFSET_PX
              targetScrollTop = Math.min(maxScroll, Math.max(0, rawTarget))
              ratio = maxScroll > 0 ? targetScrollTop / maxScroll : 0
            } else {
              ratio = (idx + 1) / (sections.length + 1)
              targetScrollTop = ratio * maxScroll
            }

            return {
              section,
              targetScrollTop,
              idealTick: Math.round(ratio * (count - 1)),
            }
          })

          // Preserve strict document order while preventing duplicate tick collisions.
          const resolvedTicks = measured.map((item) => item.idealTick)
          if (resolvedTicks.length > 1 && count >= resolvedTicks.length) {
            for (let i = 1; i < resolvedTicks.length; i++) {
              resolvedTicks[i] = Math.max(
                resolvedTicks[i]!,
                resolvedTicks[i - 1]! + 1,
              )
            }
            if (resolvedTicks[resolvedTicks.length - 1]! > count - 1) {
              resolvedTicks[resolvedTicks.length - 1] = count - 1
              for (let i = resolvedTicks.length - 2; i >= 0; i--) {
                resolvedTicks[i] = Math.min(
                  resolvedTicks[i]!,
                  resolvedTicks[i + 1]! - 1,
                )
              }
            }
          }

          const bindings: SectionBinding[] = measured.map((item, idx) => ({
            section: item.section,
            tickIndex: Math.min(count - 1, Math.max(0, resolvedTicks[idx] ?? 0)),
            targetScrollTop: item.targetScrollTop,
          }))

          const nextMap = new Map<number, SectionBinding>()
          for (const binding of bindings) {
            nextMap.set(binding.tickIndex, binding)
          }
          sectionByTickRef.current = nextMap
          sectionBindingsRef.current = bindings
          setSectionBindings(bindings)

          // Re-sync any pinned click selection with freshly measured tick indices & scroll targets
          const pinned = pinnedSelectionRef.current
          if (pinned) {
            const refreshed = bindings.find(
              (b) => b.section.id === pinned.sectionId,
            )
            if (refreshed) {
              pinnedSelectionRef.current = {
                ...pinned,
                tickIndex: refreshed.tickIndex,
                targetTop: refreshed.targetScrollTop,
              }
            } else {
              pinnedSelectionRef.current = null
            }
          }
        }
      }

      syncScrollImmediate()
    }

    measure()
    const ro = new ResizeObserver(measure)
    if (rail) ro.observe(rail)
    if (scrollContainer) {
      ro.observe(scrollContainer)
    } else if (document.body) {
      ro.observe(document.body)
    }
    window.addEventListener('resize', measure)
    void document.fonts?.ready.then(measure)

    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [sections, scrollContainer, tickStepPx, getScrollMetrics, syncScrollImmediate])

  // Focus active/first section when mobile outline opens and close on outside click or Escape
  useEffect(() => {
    if (!mobileSheetOpen) return
    const frame = window.requestAnimationFrame(() => {
      const sheet = mobileSheetRef.current
      if (!sheet) return
      const targetBtn =
        sheet.querySelector<HTMLButtonElement>('[data-active="true"]') ??
        sheet.querySelector<HTMLButtonElement>('button')
      targetBtn?.focus()
    })
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (
        mobileSheetRef.current?.contains(target) ||
        mobileBtnRef.current?.contains(target)
      ) {
        return
      }
      setMobileSheetOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMobileSheetOpen(false)
        mobileBtnRef.current?.focus()
      }
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [mobileSheetOpen])

  // Clear pinned click selection when user manually scrolls via wheel/touch/keys
  useEffect(() => {
    const clearPin = () => {
      pinnedSelectionRef.current = null
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current)
        settleTimerRef.current = null
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'PageDown' ||
        event.key === 'PageUp' ||
        event.key === 'Home' ||
        event.key === 'End' ||
        event.key === ' '
      ) {
        clearPin()
      }
    }
    window.addEventListener('wheel', clearPin, { passive: true })
    window.addEventListener('touchstart', clearPin, { passive: true })
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('wheel', clearPin)
      window.removeEventListener('touchstart', clearPin)
      window.removeEventListener('keydown', onKeyDown)
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current)
        settleTimerRef.current = null
      }
    }
  }, [])

  // Lightweight RAF-throttled scroll listener
  useEffect(() => {
    const target: EventTarget = scrollContainer ?? window
    const onScroll = () => {
      if (rafRef.current !== null) return
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null
        syncScrollImmediate()
      })
    }
    syncScrollImmediate()
    target.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      target.removeEventListener('scroll', onScroll)
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [scrollContainer, syncScrollImmediate])

  const sectionByTick = useMemo(() => {
    const map = new Map<number, SectionBinding>()
    for (const binding of sectionBindings) {
      map.set(binding.tickIndex, binding)
    }
    return map
  }, [sectionBindings])

  sectionByTickRef.current = sectionByTick
  sectionBindingsRef.current = sectionBindings

  const sectionTickYs = useMemo(
    () => sectionBindings.map((b) => yForTick(b.tickIndex)),
    [sectionBindings, yForTick],
  )

  const labelPositions = useMemo(
    () => spreadLabelPositions(sectionTickYs, railHeight),
    [sectionTickYs, railHeight],
  )

  const tickIndices = useMemo(
    () => Array.from({ length: tickCount }, (_, i) => i),
    [tickCount],
  )

  const scrollToTop = useCallback(
    (top: number, instant: boolean) => {
      const reduced = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches
      const behavior: ScrollBehavior = instant || reduced ? 'auto' : 'smooth'
      if (scrollContainer) {
        scrollContainer.scrollTo({ top, behavior })
      } else {
        window.scrollTo({ top, behavior })
      }
      if (instant) {
        syncScrollImmediate()
      }
    },
    [scrollContainer, syncScrollImmediate],
  )

  const scrollToTick = useCallback(
    (tickIndex: number, instant: boolean) => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current)
        settleTimerRef.current = null
      }
      const binding = sectionByTickRef.current.get(tickIndex)
      const { scrollTop, maxScroll, containerTop } = getScrollMetrics()
      if (binding) {
        const el = document.getElementById(binding.section.id)
        const targetTop = el
          ? Math.min(
              maxScroll,
              Math.max(
                0,
                el.getBoundingClientRect().top -
                  containerTop +
                  scrollTop -
                  SCROLL_OFFSET_PX,
              ),
            )
          : binding.targetScrollTop
        pinnedSelectionRef.current = {
          sectionId: binding.section.id,
          tickIndex: binding.tickIndex,
          targetTop,
          landed: instant || Math.abs(scrollTop - targetTop) <= 12,
          expiresAt: Date.now() + 2500,
        }
        setActiveTickIndex(binding.tickIndex)
        setActiveSectionId(binding.section.id)
        scrollToTop(targetTop, instant)
        return
      }
      pinnedSelectionRef.current = null
      const count = tickCountRef.current
      const ratio = count > 1 ? tickIndex / (count - 1) : 0
      scrollToTop(ratio * maxScroll, instant)
    },
    [getScrollMetrics, scrollToTop],
  )

  const tickIndexFromClientY = useCallback((clientY: number) => {
    const rail = railRef.current
    const count = tickCountRef.current
    if (!rail || count <= 1) return 0
    const rect = rail.getBoundingClientRect()
    const uH = Math.max(1, rect.height - RAIL_PAD_PX * 2)
    const ratio = Math.min(1, Math.max(0, (clientY - rect.top - RAIL_PAD_PX) / uH))
    return Math.round(ratio * (count - 1))
  }, [])

  const updateHoveredTick = useCallback(
    (nextTick: number | null) => {
      if (nextTick === lastHoveredTickRef.current) return
      lastHoveredTickRef.current = nextTick
      setHoveredTickIndex(nextTick)
      if (nextTick !== null) {
        onHoverTick?.(sectionByTickRef.current.has(nextTick))
      }
    },
    [onHoverTick],
  )

  const handleRailPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return
      if ((event.target as HTMLElement | null)?.closest('a')) return
      event.preventDefault()
      draggingRef.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      const tickIndex = tickIndexFromClientY(event.clientY)
      updateHoveredTick(tickIndex)
      scrollToTick(tickIndex, true)
    },
    [tickIndexFromClientY, updateHoveredTick, scrollToTick],
  )

  const handleRailPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (
        !draggingRef.current &&
        (event.target as HTMLElement | null)?.closest('a')
      ) {
        return
      }
      const tickIndex = tickIndexFromClientY(event.clientY)
      updateHoveredTick(tickIndex)
      if (draggingRef.current) {
        scrollToTick(tickIndex, true)
      }
    },
    [tickIndexFromClientY, updateHoveredTick, scrollToTick],
  )

  const handleRailPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return
      draggingRef.current = false
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
      const rect = event.currentTarget.getBoundingClientRect()
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      if (!inside) {
        updateHoveredTick(null)
      }
    },
    [updateHoveredTick],
  )

  const jumpToBinding = useCallback(
    (binding: SectionBinding) => {
      onSelectSection?.(binding.section)
      const { scrollTop, maxScroll, containerTop } = getScrollMetrics()
      const el = document.getElementById(binding.section.id)
      const targetTop = el
        ? Math.min(
            maxScroll,
            Math.max(
              0,
              el.getBoundingClientRect().top -
                containerTop +
                scrollTop -
                SCROLL_OFFSET_PX,
            ),
          )
        : binding.targetScrollTop

      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current)
        settleTimerRef.current = null
      }
      pinnedSelectionRef.current = {
        sectionId: binding.section.id,
        tickIndex: binding.tickIndex,
        targetTop,
        landed: Math.abs(scrollTop - targetTop) <= 12,
        expiresAt: Date.now() + 2500,
      }
      setActiveTickIndex(binding.tickIndex)
      setActiveSectionId(binding.section.id)
      scrollToTop(targetTop, false)
    },
    [getScrollMetrics, onSelectSection, scrollToTop],
  )

  const activeTickY = Math.round(yForTick(activeTickIndex))

  const tokenStyle: CSSProperties = {
    ['--vs-primary' as string]: 'var(--primary)',
    ['--vs-ring' as string]: 'var(--primary)',
    ['--vs-foreground' as string]: 'var(--foreground)',
    ['--vs-card' as string]: 'var(--card)',
    ['--vs-border' as string]: 'var(--border)',
    ['--vs-font-ui' as string]: 'var(--font-ui)',
    ...style,
  }

  return (
    <>
      {/* Desktop right-edge discrete-tick vernier ruler (>= 1024px) */}
      <aside
        data-slot="vernier-scrollbar"
        aria-label="Document section ruler"
        style={tokenStyle}
        className={cn(
          'pointer-events-none fixed top-20 right-0 bottom-10 z-30 hidden justify-end lg:flex',
          isRevealed ? 'w-[268px]' : 'w-20',
          'transition-opacity duration-150 motion-reduce:transition-none',
          hidden ? 'opacity-0' : 'opacity-100',
          className,
        )}
      >
        <div
          ref={railRef}
          onMouseEnter={(event) => {
            setRailHovered(true)
            if (!(event.target as HTMLElement | null)?.closest('a')) {
              updateHoveredTick(tickIndexFromClientY(event.clientY))
            }
          }}
          onMouseLeave={() => {
            setRailHovered(false)
            if (!draggingRef.current) updateHoveredTick(null)
          }}
          onPointerDown={handleRailPointerDown}
          onPointerMove={handleRailPointerMove}
          onPointerUp={handleRailPointerUp}
          onPointerCancel={handleRailPointerUp}
          onFocus={() => setRailFocused(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setRailFocused(false)
              updateHoveredTick(null)
            }
          }}
          className="pointer-events-auto relative h-full w-full cursor-pointer touch-none select-none"
        >
          {/* Unified column of discrete ticks: active tick itself turns accent & extends to 16px */}
          <div
            ref={trackRef}
            role="slider"
            aria-label="Document scroll position"
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
            tabIndex={-1}
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10"
          >
            {tickIndices.map((i) => {
              const y = Math.round(yForTick(i))
              const binding = sectionByTick.get(i)
              const isActive = i === activeTickIndex
              const isHovered = i === hoveredTickIndex
              const isSection = Boolean(binding)
              const isMajor = (binding?.section.level ?? 2) === 2
              const isRead = i < activeTickIndex
              const isThick = isActive || isSection

              return (
                <span
                  key={i}
                  style={{ top: `${isThick ? y - 1 : y}px` }}
                  className={cn(
                    'pointer-events-none absolute right-4 block transition-[width,background-color] duration-150 ease-out motion-reduce:transition-none',
                    isActive
                      ? 'h-[2px] w-4 bg-[var(--vs-primary)]'
                      : isHovered
                        ? cn(
                            'w-4 bg-[var(--vs-foreground)]',
                            isSection ? 'h-[2px]' : 'h-px',
                          )
                        : isSection
                          ? cn(
                              'h-[2px] bg-[var(--vs-foreground)]',
                              isMajor ? 'w-4' : 'w-3',
                            )
                          : cn(
                              'h-px w-2',
                              isRead
                                ? 'bg-[color-mix(in_srgb,var(--vs-foreground)_14%,transparent)]'
                                : 'bg-[color-mix(in_srgb,var(--vs-foreground)_30%,transparent)]',
                            ),
                  )}
                />
              )
            })}
          </div>

          {/* Hover-revealed uppercase section links aligned to each section's tick */}
          {sectionBindings.map((binding, idx) => {
            const y = Math.round(labelPositions[idx] ?? yForTick(binding.tickIndex))
            const isMajor = (binding.section.level ?? 2) === 2
            const isActive =
              activeSectionId !== null
                ? activeSectionId === binding.section.id
                : activeTickIndex === binding.tickIndex
            const isHovered = hoveredTickIndex === binding.tickIndex
            const revealDelayMs = isRevealed ? Math.min(idx * staggerMs, 140) : 0

            return (
              <div
                key={binding.section.id}
                style={{
                  top: `${y}px`,
                  right: '40px',
                  transitionDelay: `${revealDelayMs}ms`,
                }}
                className={cn(
                  'absolute z-20 -translate-y-1/2 transition-opacity duration-150 motion-reduce:transition-none',
                  isRevealed
                    ? 'pointer-events-auto opacity-100'
                    : 'pointer-events-none opacity-0',
                )}
              >
                <a
                  href={`#${binding.section.id}`}
                  onMouseEnter={() => updateHoveredTick(binding.tickIndex)}
                  onFocus={() => updateHoveredTick(binding.tickIndex)}
                  onClick={(e) => {
                    e.preventDefault()
                    jumpToBinding(binding)
                  }}
                  style={{ fontFamily: 'var(--vs-font-ui)' }}
                  className={cn(
                    'block max-w-[216px] cursor-pointer truncate py-0.5 text-right text-[12px] leading-[15px] uppercase transition-[color,transform] duration-100 motion-reduce:transition-none',
                    'hover:-translate-x-0.5 hover:text-[var(--vs-primary)]',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--vs-ring)]',
                    isActive || isHovered
                      ? 'text-[var(--vs-primary)]'
                      : 'text-[var(--vs-foreground)]',
                    !isMajor && !isActive && !isHovered && 'opacity-75',
                  )}
                >
                  {binding.section.label}
                </a>
              </div>
            )
          })}

          {/* Live 0.00–1.00 decimal readout locked 1:1 beside the active tick when collapsed */}
          <span
            style={{
              fontFamily: 'var(--vs-font-ui)',
              top: `${activeTickY}px`,
            }}
            className={cn(
              'pointer-events-none absolute right-10 z-30 -translate-y-1/2 text-[11px] leading-none tabular-nums text-[var(--vs-primary)] transition-opacity duration-150 motion-reduce:transition-none',
              isRevealed ? 'opacity-0' : 'opacity-100',
            )}
          >
            {progressText}
          </span>
        </div>
      </aside>

      {/* Mobile/tablet 2px top scroll progress bar (< 1024px) */}
      <ScrollProgress
        springOptions={{ bounce: 0 }}
        className={cn(
          'fixed top-0 z-40 h-0.5 bg-[var(--primary)] transition-opacity duration-150 motion-reduce:transition-none lg:hidden',
          hidden ? 'opacity-0' : 'opacity-100',
        )}
      />

      {/* Mobile/tablet 44×44px floating progress & outline sheet button (< 1024px) */}
      {!hidden ? (
        <div className="lg:hidden">
          <button
            ref={mobileBtnRef}
            type="button"
            aria-label={
              sections.length > 0
                ? `Document outline (${progressText} read)`
                : `Reading progress ${progressText}`
            }
            aria-expanded={sections.length > 0 ? mobileSheetOpen : undefined}
            onClick={() => {
              if (sections.length === 0) return
              setMobileSheetOpen((prev) => !prev)
            }}
            className={cn(
              'fixed right-4 bottom-4 z-50 flex h-11 w-11 items-center justify-center rounded-none border border-[var(--border)] bg-[var(--card)] font-[family-name:var(--font-ui)] text-[10px] tabular-nums text-[var(--primary)] shadow-[var(--popover-shadow)] transition-colors',
              sections.length > 0
                ? 'cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--surface)]'
                : 'cursor-default',
              'focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
            )}
          >
            {progressText}
          </button>

          {mobileSheetOpen && sections.length > 0 ? (
            <div
              ref={mobileSheetRef}
              role="dialog"
              aria-label="Document sections"
              className="fixed right-4 bottom-[68px] z-50 flex max-h-[60vh] w-[240px] flex-col gap-0.5 overflow-y-auto rounded-none border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-[var(--popover-shadow)]"
            >
              <div className="px-2.5 pt-1 pb-1 font-[family-name:var(--font-ui)] text-[9px] uppercase tracking-[0.08em] text-[var(--faint)]">
                Sections
              </div>
              {sections.map((section, idx) => {
                const isActive = activeSectionId === section.id
                return (
                  <button
                    key={section.id}
                    type="button"
                    data-active={isActive ? 'true' : undefined}
                    onClick={() => {
                      setMobileSheetOpen(false)
                      const binding = sectionBindings.find(
                        (b) => b.section.id === section.id,
                      )
                      if (binding) {
                        jumpToBinding(binding)
                      } else {
                        onSelectSection?.(section)
                        document
                          .getElementById(section.id)
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }
                    }}
                    className={cn(
                      'flex min-h-[34px] w-full cursor-pointer items-center gap-2 rounded-none px-2.5 py-1.5 text-left font-sans text-[12.5px] transition-colors',
                      'focus-visible:outline-[1.5px] focus-visible:outline-offset-[-1.5px] focus-visible:outline-[var(--primary)]',
                      section.level === 3 && 'pl-5',
                      isActive
                        ? 'bg-[var(--accent-wash)] text-[var(--primary)]'
                        : 'text-[var(--muted-foreground)] hover:bg-[var(--accent-wash)] hover:text-[var(--heading)]',
                    )}
                  >
                    <span className="shrink-0 font-[family-name:var(--font-ui)] text-[9.5px] text-[var(--faint)]">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="truncate">{section.label}</span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
