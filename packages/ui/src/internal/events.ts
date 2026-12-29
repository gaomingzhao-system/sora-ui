import { nextTick } from 'vue'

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

/**
 * A key that belongs to an input method (Japanese, Chinese, Korean, ...): Enter
 * confirms its text and the arrows walk its candidates. Safari sends the
 * confirming Enter after the composition has ended, where only the legacy key
 * code 229 tells it apart (https://webkit.org/b/165004).
 */
export const isComposing = (event: KeyboardEvent): boolean => event.isComposing || event.keyCode === 229

/** Report a new value the way a native control does: `input`, then `change`. */
export const notifyChange = (control: Element | null | undefined): void => {
  for (const type of ['input', 'change']) control?.dispatchEvent(new Event(type, { bubbles: true }))
}

/**
 * The same for a value that was only just handed to the application: a form
 * may send itself on `change`, so it hears of it once it holds the new value.
 * The choice may also have removed the field; then the form is told directly.
 */
export const notifyChosen = (control: Element | null): void => {
  const form = control?.closest('form')
  void nextTick(() => notifyChange(control?.isConnected ? control : form))
}
