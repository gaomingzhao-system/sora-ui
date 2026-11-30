/** Keys that move focus/selection. */
export type NavigationIntent = 'next' | 'previous' | 'first' | 'last'

/**
 * Map an arrow/Home/End key to an intent for a list laid out along
 * `orientation`: right and down move forward, left and up move back.
 */
export const navigationIntent = (
  event: KeyboardEvent,
  orientation: 'horizontal' | 'vertical' | 'both',
): NavigationIntent | undefined => {
  if (event.altKey || event.ctrlKey || event.metaKey) return undefined
  switch (event.key) {
    case 'ArrowDown':
      return orientation === 'horizontal' ? undefined : 'next'
    case 'ArrowUp':
      return orientation === 'horizontal' ? undefined : 'previous'
    case 'ArrowRight':
      return orientation === 'vertical' ? undefined : 'next'
    case 'ArrowLeft':
      return orientation === 'vertical' ? undefined : 'previous'
    case 'Home':
      return 'first'
    case 'End':
      return 'last'
    default:
      return undefined
  }
}

/** A single printable character typed without a command modifier. */
export const isPrintableKey = (event: KeyboardEvent): boolean =>
  event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey
