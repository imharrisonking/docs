import { motion, useScroll, useSpring, type SpringOptions } from 'motion/react'
import type { RefObject } from 'react'
import { cn } from '~/lib/utils'

export type ScrollProgressProps = {
  className?: string
  springOptions?: SpringOptions
  containerRef?: RefObject<HTMLElement | null>
}

const DEFAULT_SPRING_OPTIONS: SpringOptions = {
  stiffness: 200,
  damping: 50,
  restDelta: 0.001,
}

/**
 * Spring-interpolated top scroll progress bar ported from `../portfolio`.
 * Uses `motion/react`'s `useScroll` + `useSpring` for smooth 60/120fps mobile scrolling.
 */
export function ScrollProgress({
  className,
  springOptions,
  containerRef,
}: ScrollProgressProps) {
  const { scrollYProgress } = useScroll(
    containerRef ? { container: containerRef } : undefined,
  )

  const scaleX = useSpring(scrollYProgress, {
    ...DEFAULT_SPRING_OPTIONS,
    ...(springOptions ?? {}),
  })

  return (
    <motion.div
      data-slot="scroll-progress-bar"
      aria-hidden="true"
      className={cn(
        'pointer-events-none inset-x-0 top-0 h-0.5 origin-left',
        className,
      )}
      style={{
        scaleX,
      }}
    />
  )
}
