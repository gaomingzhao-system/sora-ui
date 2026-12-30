import { onBeforeUnmount, onMounted, shallowRef, watch, type Ref } from 'vue'
import { activeElement, returnFocus } from '../internal/focus.ts'
import { useLayer, type SoraCloseReason } from './use-layer.ts'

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
  /** Ask the owner to close it (`reason` is reported to `onClose`). */
  close(reason: SoraCloseReason): void
  onBeforetoggle(event: Event): void
  onToggle(event: Event): void
  onClose(): void
  onPointerdown(event: PointerEvent): void
  onClick(event: MouseEvent): void
}

/** Keeps a `v-model:open` boolean and a native, modal `<dialog>` in sync, and applies the dismissal policy. */
export const useModalDialog = (options: UseModalDialogOptions): ModalDialogBindings => {
  const { element, open } = options
  /** From the moment it is shown until its closing has been reported. */
  let shown = false
  let pressedOnBackdrop = false

  const layer = useLayer({
    element,
    open,
    closeOnEscape: options.closeOnEscape,
    closedByBrowser: 'programmatic',
  })

  const show = (): void => {
    const dialog = element()
    if (!dialog?.isConnected) return
    shown = true
    layer.show()
    const target = options.initialFocus?.() ?? dialog.querySelector<HTMLElement>('[data-autofocus]')
    target?.focus()
  }

  const finish = (): void => {
    if (!shown) return
    shown = false
    const reason = layer.reason ?? 'programmatic'
    layer.finish()
    layer.restoreFocus(options.returnFocus?.())
    options.onClose?.(reason)
  }

  watch(
    open,
    (value) => {
      if (value) show()
      else if (layer.isOpen()) layer.hide()
      else finish()
    },
    { flush: 'post' },
  )

  onMounted(() => {
    if (open.value) show()
  })

  onBeforeUnmount(() => {
    // Leaving a modal dialog open would keep the page inert.
    layer.hide()
    // Its owner may answer a request by removing it.
    if (layer.reason) finish()
  })

  return {
    close: layer.ask,
    onBeforetoggle: layer.onBeforetoggle,
    onToggle: layer.onToggle,
    onClose: () => {
      // Fires for every way a dialog closes, including form[method=dialog], but
      // a task late: the owner may have opened the dialog again by then.
      if (layer.isOpen()) return
      if (open.value) layer.askAfterwards()
      else finish()
    },
    onPointerdown: (event) => {
      pressedOnBackdrop = event.target === element()
    },
    onClick: (event) => {
      // A click whose press and release both hit the dialog box itself is a
      // backdrop click (the panel covers the rest of the dialog).
      const onBackdrop = pressedOnBackdrop && event.target === element()
      pressedOnBackdrop = false
      if (onBackdrop && options.closeOnBackdrop()) layer.ask('backdrop')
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
  /** What had the focus before the popover was shown. */
  let opener: Element | null = null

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
      const element = options.element()
      if (closing && element) returnFocus(element, opener)
      if (closing) mirror(false)
      else opener = activeElement()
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
