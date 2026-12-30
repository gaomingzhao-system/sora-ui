import { nextTick } from 'vue'
import { DISMISSIBLE_POPOVER } from './focus.ts'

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

/**
 * Enter or Space that is held down. It has done its work with the first event,
 * and has perhaps moved the focus here: it must not press anything else.
 */
export const isHeld = (event: KeyboardEvent): boolean =>
  event.repeat && (event.key === 'Enter' || event.key === ' ')

/** What the browser closes on Escape before anything below it: menus, popovers, and the list of a native select. */
const CLOSES_FIRST = `:is(${DISMISSIBLE_POPOVER}, select:open)`

/**
 * Whether an Escape is meant for `layer`, a dialog or a sheet: it was pressed
 * inside, and nothing in there has a use for it. To be asked last, on `window`,
 * so that everyone else had a chance to prevent it.
 */
export const isEscapeFor = (event: KeyboardEvent, layer: Element): boolean => {
  if (event.key !== 'Escape' || event.defaultPrevented || isComposing(event)) return false
  if (!isFrom(event, layer) || document.querySelector(CLOSES_FIRST)) return false
  const [target] = event.composedPath()
  // The browser empties a search field.
  return !(target instanceof HTMLInputElement && target.type === 'search' && target.value !== '')
}

/** Whether `event` happened in `layer`, and not in a dialog inside it. */
export const isFrom = (event: Event, layer: Element): boolean =>
  event.composedPath().find((node) => node === layer || node instanceof HTMLDialogElement) === layer

/** Report a new value the way a native control does: `input`, then `change`. */
export const notifyChange = (control: Element | null | undefined): void => {
  for (const type of ['input', 'change']) control?.dispatchEvent(new Event(type, { bubbles: true }))
}

/**
 * The same for a value that was only just handed to the application: a form
 * may send itself on `change`, so it hears of it once it holds the new value.
 * The choice may also have removed the field; then the form is told directly.
 * To be called last: it waits for the changes on screen that are due by then.
 */
export const notifyChosen = (control: Element | null): void => {
  const form = control?.closest('form')
  void nextTick(() => notifyChange(control?.isConnected ? control : form))
}
