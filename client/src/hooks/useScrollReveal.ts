import { useEffect, useRef, useCallback } from 'react'

export interface ScrollRevealOptions {
  threshold?: number
  rootMargin?: string
}

/**
 * useScrollReveal Hook
 * Lightweight IntersectionObserver hook for high-performance section reveals.
 * Animate each element strictly once (no repeated triggers during scroll).
 * Automatically unobserves elements after revelation.
 */
export function useScrollReveal(options: ScrollRevealOptions = {}) {
  const { threshold = 0.12, rootMargin = '0px 0px -40px 0px' } = options
  const elementsRef = useRef<Set<HTMLElement>>(new Set())

  // Register element to be observed
  const registerRef = useCallback((element: HTMLElement | null) => {
    if (element) {
      elementsRef.current.add(element)
      element.classList.add('kala-reveal')
    }
  }, [])

  useEffect(() => {
    // If IntersectionObserver is unavailable or user prefers reduced motion, reveal all immediately
    if (
      typeof window === 'undefined' ||
      !('IntersectionObserver' in window) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      elementsRef.current.forEach((el) => el.classList.add('is-revealed'))
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const target = entry.target as HTMLElement
            target.classList.add('is-revealed')
            // Strictly once: unobserve as soon as it enters viewport
            observer.unobserve(target)
            elementsRef.current.delete(target)
          }
        })
      },
      {
        threshold,
        rootMargin,
      }
    )

    elementsRef.current.forEach((el) => {
      observer.observe(el)
    })

    return () => {
      observer.disconnect()
    }
  }, [threshold, rootMargin])

  return registerRef
}

export default useScrollReveal
