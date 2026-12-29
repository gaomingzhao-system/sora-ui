import { watch, type ShallowRef } from 'vue'

/**
 * Hear of every reset of the form a control belongs to. The event is
 * prevented when SoraForm handles it: it resets its store instead of the DOM.
 */
export const useFormReset = (
  control: Readonly<ShallowRef<HTMLInputElement | null>>,
  onReset: (event: Event) => void,
): void => {
  watch(
    () => control.value?.form,
    (form, _previous, onCleanup) => {
      const abort = new AbortController()
      form?.addEventListener('reset', onReset, { signal: abort.signal })
      onCleanup(() => abort.abort())
    },
    { immediate: true, flush: 'post' },
  )
}
