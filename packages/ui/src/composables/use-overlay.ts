import { nextTick, onBeforeUnmount, onMounted, shallowRef, watch, type Ref } from 'vue'
import { activeElement, canFocus, closestFocusable, leavePopovers } from '../internal/focus.ts'

/** Why an overlay closed (`drag`: a sheet that was swiped away). */
export type SoraCloseReason = 'escape' | 'backdrop' | 'drag' | 'action' | 'programmatic'

export interface UseModalDialogOptions {
  element: () => HTMLDialogElement | null
  open: Ref<boolean>
  closeOnEscape: () => boolean
  closeOnBackdrop: () => boolean
  /** Element to focus when the dialog opens (defaults to `[data-autofocus]`, then native behaviour). */
  initialFocus?: () => HTMLElement | null | undefined
  /** Where focus goes on close when the opener is gone, or to override it. */
  returnFocus?: () => HTMLElement | null | undefined
  onClose?: (reason: SoraCloseReason) => void
}

export interface ModalDialogBindings {
  /** Close through the component (`reason` is reported to `onClose`). */
  close(reason?: SoraCloseReason): void
  onCancel(event: Event): void
  onClose(): void
  onPointerdown(event: PointerEvent): void
  onClick(event: MouseEvent): void
}

/**
 * Keeps a `v-model:open` boolean and a native `<dialog>` in sync.
 *
 * The native element is the source of truth for modality, the top layer,
 * inertness of the page and Escape handling; this composable only mirrors
 * state, applies the dismissal policy and repairs focus restoration when the
 * opener has been removed.
 */
export const useModalDialog = (options: UseModalDialogOptions): ModalDialogBindings => {
  let opener: Element | null = null
  let reason: SoraCloseReason = 'programmatic'
  let pressedOnBackdrop = false

  const show = (): void => {
    const element = options.element()
    if (!element || element.open || !element.isConnected) return
    leavePopovers(element)
    opener = activeElement()
    reason = 'programmatic'
    element.showModal()
    const target = options.initialFocus?.() ?? element.querySelector<HTMLElement>('[data-autofocus]')
    target?.focus()
  }

  /** By way of the model: its owner knows at once, may open the dialog again right after, or keep it open. */
  const close = (nextReason: SoraCloseReason = 'programmatic'): void => {
    reason = nextReason
    options.open.value = false
    void nextTick(() => {
      if (options.open.value) reason = 'programmatic'
    })
  }

  const restoreFocus = (): void => {
    const explicit = options.returnFocus?.()
    if (canFocus(explicit)) {
      explicit.focus()
      return
    }
    if (canFocus(opener)) {
      // The browser already restores focus to the opener; repair it only if needed.
      if (activeElement() !== opener) opener.focus()
      return
    }
    closestFocusable(options.element())?.focus()
  }

  watch(
    options.open,
    (open) => {
      if (open) show()
      else options.element()?.close()
    },
    { flush: 'post' },
  )

  onMounted(() => {
    if (options.open.value) show()
  })

  onBeforeUnmount(() => {
    // Leaving a modal dialog open would keep the page inert.
    const element = options.element()
    if (element?.open) element.close()
  })

  return {
    close,
    onCancel: (event) => {
      // `cancel` is the close request (Escape, Android back, ...). The owner answers it, through the model.
      event.preventDefault()
      if (options.closeOnEscape()) close('escape')
    },
    onClose: () => {
      // Fires for every way a dialog closes, including form[method=dialog], but
      // a task late: the owner may have opened the dialog again by then.
      if (options.element()?.open) return
      const closedBy = reason
      reason = 'programmatic'
      opener = canFocus(opener) ? opener : null
      options.open.value = false
      restoreFocus()
      opener = null
      options.onClose?.(closedBy)
      // An owner that opens it again right here changes nothing the watcher could see, nor does one that
      // keeps it open. (After a few times of Escape in a row, the browser closes a dialog without asking.)
      void nextTick(() => {
        if (options.open.value) show()
      })
    },
    onPointerdown: (event) => {
      pressedOnBackdrop = event.target === options.element()
    },
    onClick: (event) => {
      // A click whose press and release both hit the dialog box itself is a
      // backdrop click (the panel covers the rest of the dialog).
      const onBackdrop = pressedOnBackdrop && event.target === options.element()
      pressedOnBackdrop = false
      if (onBackdrop && options.closeOnBackdrop()) close('backdrop')
    },
  }
}

export interface UsePopoverOptions {
  element: () => HTMLElement | null
  open: Ref<boolean>
}

export interface PopoverBindings {
  onBeforetoggle(event: Event): void
  onToggle(event: Event): void
  /** Whether it is closing right now. The click that dismissed it must not open it again. */
  isClosing(): boolean
}

/** Keeps a boolean and a native `popover` element in sync (both directions). */
export const usePopover = (options: UsePopoverOptions): PopoverBindings => {
  /** Set from a closing `beforetoggle` until the popover shows again or `toggle` arrives. */
  let closing = false
  /** What the owner asked for, or was told, last. It may follow late, or not at all. */
  let known = false

  /** Does nothing when the popover already is what it should be. */
  const toggle = (shown: boolean): void => {
    const element = options.element()
    if (element?.isConnected) element.togglePopover(shown)
  }

  const sync = (): void => {
    known = options.open.value
    // A popover that is already being hidden is not hidden a second time.
    if (known || !closing) toggle(known)
  }

  /** Only a change the browser made is written back; the owner already knows its own. */
  const mirror = (shown: boolean): void => {
    if (known !== shown) options.open.value = known = shown
  }

  watch(options.open, sync, { flush: 'post' })
  onMounted(sync)
  onBeforeUnmount(() => {
    known = options.open.value
    toggle(false)
  })

  return {
    onBeforetoggle: (event) => {
      // Light dismiss and Escape close the popover natively. `toggle` reports
      // that a task later, so a key pressed in between (Escape, then Enter on
      // the trigger) would still see the popover as open; closing is mirrored
      // here, synchronously. Opening is not: the popover is not shown yet at
      // this point, and whatever reacts to it (moving focus in) has to wait.
      closing = (event as ToggleEvent).newState === 'closed'
      if (closing) mirror(false)
    },
    onToggle: (event) => {
      closing = false
      // The event comes a task late: the element may be gone, and another one show the same state.
      if (options.element()) mirror((event as ToggleEvent).newState === 'open')
    },
    isClosing: () => closing,
  }
}

/**
 * Turns `true` when an overlay opens for the first time, and stays so. Costly
 * content is created then rather than with the page, and kept from there on:
 * closing is animated, and opening again should be instant.
 *
 * `open` follows a native invoker (`popovertarget`) a task late, when the empty
 * popover can be on screen already. Its button sets this ref in `click`, before
 * the browser acts on that.
 */
export const useOpened = (open: Readonly<Ref<boolean>>): Ref<boolean> => {
  const opened = shallowRef(open.value)
  watch(
    open,
    () => {
      opened.value = true
    },
    { once: true },
  )
  return opened
}
