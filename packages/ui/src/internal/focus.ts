const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/** A popover that the browser closes by itself: on Escape, on a press outside, and for a modal dialog. */
export const DISMISSIBLE_POPOVER = ':popover-open:not([popover="manual"])'

/** Whether `element` can still have the focus (connected, visible, enabled, not in a dialog that is closing). */
export const canFocus = (element: Element | null | undefined): element is HTMLElement =>
  element instanceof HTMLElement &&
  element.isConnected &&
  !element.closest('[inert], dialog:not([open])') &&
  !(element as HTMLButtonElement).disabled &&
  element.checkVisibility({ visibilityProperty: true })

/**
 * Where focus should go when the element that opened an overlay no longer
 * exists: the closest focusable ancestor of `origin`, if any.
 */
export const closestFocusable = (origin: Element | null | undefined): HTMLElement | undefined => {
  let node = origin?.parentElement
  while (node) {
    if (node.matches(FOCUSABLE_SELECTOR) && canFocus(node)) return node
    node = node.parentElement
  }
  return undefined
}

/** The focused element, also inside open shadow roots. */
export const activeElement = (): Element | null => {
  let active = document.activeElement
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
  return active
}

/**
 * Give the focus back to `origin` if it is in `popover`, which is about to be
 * hidden. The browser does so only for an `auto` popover that is not inside
 * another one.
 */
export const returnFocus = (popover: HTMLElement, origin: Element | null): void => {
  if (popover.popover === 'auto' && !popover.parentElement?.closest(DISMISSIBLE_POPOVER)) return
  if (popover.matches(':focus-within') && canFocus(origin)) origin.focus({ preventScroll: true })
}

/**
 * Close the menus and popovers the focus is in, before `dialog` opens as a modal one.
 *
 * The browser closes them then too, but leaves the focus on what is hidden now,
 * and there the dialog would return it. Closed before, they give it back to
 * their own button, which is where it belongs when the dialog closes.
 */
export const leavePopovers = (dialog: Element): void => {
  for (;;) {
    const popover = activeElement()?.closest<HTMLElement>(DISMISSIBLE_POPOVER)
    if (!popover || popover.contains(dialog)) return
    popover.hidePopover()
  }
}
