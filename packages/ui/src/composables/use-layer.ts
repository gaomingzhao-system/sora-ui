import { nextTick, onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'
import { isEscapeFor, isFrom } from '../internal/events.ts'
import { activeElement, canFocus, closestFocusable, leavePopovers, returnFocus } from '../internal/focus.ts'

/** Why an overlay closed (`drag`: a sheet that was swiped away). */
export type SoraCloseReason = 'escape' | 'backdrop' | 'drag' | 'action' | 'programmatic'

export interface UseLayerOptions {
  /** A `<dialog>`, or the manual popover of a sheet that is not modal. */
  element: () => HTMLElement | null
  open: Ref<boolean>
  /** Whether Escape, and what stands for it on other platforms, may close it. */
  closeOnEscape: () => boolean
  /** Reported when the browser closes it by itself, as it does for `<form method="dialog">`. */
  closedByBrowser: SoraCloseReason
}

export interface Layer {
  /** What the owner was asked to close it for. It may answer later. */
  readonly reason: SoraCloseReason | undefined
  isOpen(): boolean
  show(): void
  hide(): void
  /** Ask the owner to close it. */
  ask(reason: SoraCloseReason): void
  /** The same for a `<dialog>` that the browser has closed already. It is shown again if the owner keeps it. */
  askAfterwards(): void
  /** It is gone: stop listening, and forget what the owner was asked for. */
  finish(): void
  /** Repairs what the browser could not do: give the focus back to `target`, or to where it came from. */
  restoreFocus(target?: HTMLElement | null): void
  onBeforetoggle(event: Event): void
  onToggle(event: Event): void
}

/**
 * The native element of a dialog or a sheet. It provides the top layer and, if
 * it is modal, an inert page and focus containment.
 *
 * Whether it closes is up to the owner of `open`. Whatever wants to close it
 * asks the owner by way of that model, who may follow at once, later (it saves
 * first), by removing the component, or not at all.
 */
export const useLayer = ({ element, open, closeOnEscape, closedByBrowser }: UseLayerOptions): Layer => {
  let reason: SoraCloseReason | undefined
  /** What had the focus before it was shown, and before it was closed. */
  let opener: Element | null = null
  let focused: Element | null = null
  /** Counts how often the browser has closed it without asking. */
  const unasked = shallowRef(0)

  const isOpen = (): boolean => element()?.matches('dialog[open], :popover-open') ?? false

  const show = (): void => {
    const layer = element()
    if (!layer) return
    reason = undefined
    window.addEventListener('pointerdown', onInteraction)
    window.addEventListener('keydown', onKeydown)
    // Here rather than in a template, so that it comes after the application's own, which can prevent it.
    layer.addEventListener('cancel', onCancel)
    // A button with `command="show-modal"` may have opened it.
    if (isOpen()) return
    if (!(layer instanceof HTMLDialogElement)) {
      opener = activeElement()
      layer.showPopover()
      return
    }
    leavePopovers(layer)
    opener = activeElement()
    layer.showModal()
  }

  const hide = (): void => {
    const layer = element()
    if (!layer || !isOpen()) return
    if (layer instanceof HTMLDialogElement) {
      layer.close()
    } else {
      returnFocus(layer, opener)
      layer.hidePopover()
    }
  }

  const ask = (why: SoraCloseReason): void => {
    if (!open.value) return
    reason = why
    open.value = false
  }

  const finish = (): void => {
    reason = undefined
    focused = null
    window.removeEventListener('pointerdown', onInteraction)
    window.removeEventListener('keydown', onKeydown)
  }

  /** The user goes on inside, so a request that was not answered yet is history. */
  const onInteraction = (event: Event): void => {
    const layer = element()
    if (layer && open.value && isFrom(event, layer)) reason = undefined
  }

  const onKeydown = (event: KeyboardEvent): void => {
    onInteraction(event)
    const layer = element()
    if (!layer || !isEscapeFor(event, layer)) return
    // Chromium takes an Escape right after another one for an attempt to get out, and then closes, without
    // asking, whatever was opened since the last click. `requestClose()` always asks, for this dialog only.
    if (layer instanceof HTMLDialogElement) {
      event.preventDefault()
      if (closeOnEscape() && !event.repeat) layer.requestClose()
    } else if (closeOnEscape()) {
      event.preventDefault()
      if (!event.repeat) ask('escape')
    }
  }

  /** The close request of a `<dialog>`: `requestClose()`, Android's back button, an Escape that was pressed elsewhere. */
  const onCancel = (event: Event): void => {
    if (event.target !== element() || event.defaultPrevented) return
    event.preventDefault()
    if (!closeOnEscape()) return
    if (event.cancelable) ask('escape')
    // The browser closes it all the same, and `close` comes next.
    else reason = 'escape'
  }

  const askAfterwards = (): void => {
    reason ??= closedByBrowser
    // First, because the callbacks after an update run in the order in which they became due: the dialog is
    // back before the owner shows something in answer. A question whether to discard the changes belongs on top.
    unasked.value++
    open.value = false
  }

  watch(
    unasked,
    () => {
      const layer = element()
      if (!open.value || !(layer instanceof HTMLDialogElement)) return
      layer.showModal()
      if (canFocus(focused)) focused.focus({ preventScroll: true })
    },
    { flush: 'post' },
  )

  onBeforeUnmount(() => {
    window.removeEventListener('pointerdown', onInteraction)
    window.removeEventListener('keydown', onKeydown)
  })

  return {
    get reason() {
      return reason
    },
    isOpen,
    show,
    hide,
    ask,
    askAfterwards,
    finish,
    restoreFocus: (target) => {
      const active = activeElement()
      // If the focus is somewhere, the browser has put it there, or the application.
      const isLost = active === document.body || !canFocus(active)
      if (canFocus(target)) target.focus()
      else if (isLost) (canFocus(opener) ? opener : closestFocusable(element()))?.focus()
      opener = null
    },
    onBeforetoggle: (event) => {
      // The browser is about to move the focus.
      if ((event as ToggleEvent).newState === 'closed') focused = activeElement()
      else opener ??= activeElement()
    },
    onToggle: (event) => {
      if ((event as ToggleEvent).newState !== 'open' || open.value) return
      // Opened by the browser. The owner hears of it now, and may refuse.
      open.value = true
      void nextTick(() => {
        if (!open.value) hide()
      })
    },
  }
}
