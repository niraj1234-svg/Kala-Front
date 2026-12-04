import { useEffect, useState, useRef, type RefObject } from 'react'

export interface ScrollProgressOptions {
  /**
   * Viewport trigger start ratio: e.g. 0.85 means when element top reaches 85% of viewport height (near bottom).
   * Default: 0.85
   */
  startRatio?: number
  /**
   * Viewport trigger end ratio: e.g. 0.25 means when element top reaches 25% of viewport height.
   * Default: 0.25
   */
  endRatio?: number
  /**
   * If true, links scroll progress over the full entry and passage of the element.
   * Default: true
   */
  useElementTravel?: boolean
  /**
   * Manual override progress (0.0 to 1.0). If provided, takes precedence over window scroll.
   */
  manualProgress?: number | null
}

/**
 * High-performance hook for continuous, bidirectional scroll-linked animations.
 * Progress smoothly moves 0.0 -> 1.0 as the user scrolls down,
 * and seamlessly reverses 1.0 -> 0.0 as the user scrolls up.
 * Respects prefers-reduced-motion by returning 1.0 immediately.
 */
export function useScrollProgress<T extends HTMLElement = HTMLDivElement>(
  options: ScrollProgressOptions = {}
): [RefObject<T | null>, number] {
  const {
    startRatio = 0.88,
    endRatio = 0.25,
    useElementTravel = true,
    manualProgress = null,
  } = options

  const ref = useRef<T | null>(null)
  const [progress, setProgress] = useState<number>(0)

  useEffect(() => {
    // If manual progress is passed (e.g. for user inspection slider), use it
    if (manualProgress !== null && manualProgress !== undefined) {
      setProgress(Math.max(0, Math.min(1, manualProgress)))
      return
    }

    // Check prefers-reduced-motion
    if (typeof window !== 'undefined') {
      const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
      if (mediaQuery.matches) {
        setProgress(1.0)
        return
      }
    }

    let ticking = false

    const calculateProgress = () => {
      const el = ref.current
      if (!el) {
        ticking = false
        return
      }

      const rect = el.getBoundingClientRect()
      const vh = window.innerHeight || 800

      // When element is far below viewport
      if (rect.top > vh) {
        setProgress(0)
        ticking = false
        return
      }

      const startY = vh * startRatio

      if (useElementTravel) {
        // Range spans from element top entering startY to element center reaching upper-mid viewport
        const totalTravel = (startY - vh * endRatio) + rect.height * 0.35
        const currentTravel = startY - rect.top
        const raw = currentTravel / (totalTravel || 1)
        const clamped = Math.max(0, Math.min(1, raw))
        setProgress(clamped)
      } else {
        const endY = vh * endRatio
        const raw = (startY - rect.top) / (startY - endY || 1)
        const clamped = Math.max(0, Math.min(1, raw))
        setProgress(clamped)
      }

      ticking = false
    }

    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(calculateProgress)
        ticking = true
      }
    }

    calculateProgress()

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })

    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [startRatio, endRatio, useElementTravel, manualProgress])

  return [ref, progress]
}
