import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Transition,
  type Variants,
} from 'motion/react'
import { useId, useMemo } from 'react'
import { cn } from '~/lib/utils'

export interface TextMorphProps {
  children: string
  as?: 'span' | 'p' | 'div'
  className?: string
  style?: React.CSSProperties
  variants?: Variants
  transition?: Transition
}

const DEFAULT_VARIANTS: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
}

/** Docs App v44 spring(280, 18, 0.3) matching Motion Primitives TextMorph. */
export const TEXT_MORPH_SPRING: Transition = {
  type: 'spring',
  stiffness: 280,
  damping: 18,
  mass: 0.3,
}

export interface TextMorphChar {
  id: string
  label: string
}

export function tokenizeTextMorph(text: string, uniqueId: string): TextMorphChar[] {
  const charCounts: Record<string, number> = {}
  return Array.from(text).map((char) => {
    const lowerChar = char.toLowerCase()
    charCounts[lowerChar] = (charCounts[lowerChar] || 0) + 1
    return {
      id: `${uniqueId}-${lowerChar}${charCounts[lowerChar]}`,
      label: char === ' ' ? '\u00A0' : char,
    }
  })
}

export function TextMorph({
  children,
  as = 'span',
  className,
  style,
  variants = DEFAULT_VARIANTS,
  transition = TEXT_MORPH_SPRING,
}: TextMorphProps) {
  const uniqueId = useId()
  const prefersReducedMotion = useReducedMotion()

  const characters = useMemo(
    () => tokenizeTextMorph(children, uniqueId),
    [children, uniqueId],
  )

  const Component = as

  if (prefersReducedMotion) {
    return (
      <Component
        className={cn('inline-block whitespace-nowrap', className)}
        style={style}
      >
        {children}
      </Component>
    )
  }

  return (
    <Component
      className={cn('relative inline-flex whitespace-nowrap', className)}
      aria-label={children}
      style={style}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {characters.map((character) => (
          <motion.span
            key={character.id}
            layoutId={character.id}
            className="inline-block"
            aria-hidden="true"
            initial="initial"
            animate="animate"
            exit="exit"
            variants={variants}
            transition={transition}
          >
            {character.label}
          </motion.span>
        ))}
      </AnimatePresence>
    </Component>
  )
}
