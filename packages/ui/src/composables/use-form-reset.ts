import { watch, type ShallowRef } from 'vue'

/**
 * Fired on the `<form>` of a SoraForm after its store has been reset. Not
 * `reset`: that announces a reset, and the application may answer it with one.
 */
export const STORE_RESET = 'sora-reset'

/**
 * Hear of every reset of the form a control belongs to: by the browser, which
 * restores the DOM defaults, and by SoraForm, which resets its store instead.
 */
export const useFormReset = (
  control: Readonly<ShallowRef<HTMLInputElement | null>>,
  onReset: (by: 'browser' | 'store') => void,
): void => {
  watch(
    () => control.value?.form,
    (form, _previous, onCleanup) => {
      const abort = new AbortController()
      const { signal } = abort
      const onNativeReset = (event: Event): void => {
        if (!event.defaultPrevented) onReset('browser')
      }
      form?.addEventListener('reset', onNativeReset, { signal })
      form?.addEventListener(STORE_RESET, () => onReset('store'), { signal })
      onCleanup(() => abort.abort())
    },
    { immediate: true, flush: 'post' },
  )
}
