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

/** Whether `element` can still receive focus (connected, visible, enabled). */
export const canFocus = (element: Element | null | undefined): element is HTMLElement =>
  element instanceof HTMLElement &&
  element.isConnected &&
  !element.closest('[inert]') &&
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
 * Close the menus and popovers the focus is in, before `dialog` opens as a modal one.
 *
 * The browser closes them then too, but leaves the focus on what is hidden now,
 * and there the dialog would return it. Closed before, they give it back to
 * their own button, which is where it belongs when the dialog closes.
 */
export const leavePopovers = (dialog: Element): void => {
  for (;;) {
    const popover = activeElement()?.closest<HTMLElement>(':popover-open:not([popover="manual"])')
    if (!popover || popover.contains(dialog)) return
    popover.hidePopover()
  }
}
