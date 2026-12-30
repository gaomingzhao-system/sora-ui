import { computed } from 'vue'
import { mergeIds } from '../internal/attributes.ts'
import { useSoraId } from '../internal/ids.ts'

export interface FieldStateOptions {
  /** Id the caller chose for the control. */
  id: () => string | undefined
  /** The hint, whatever it is made of: only its presence counts. */
  hint: () => unknown
  error?: () => string | readonly string[] | null | undefined
  /** Marked invalid without a message. */
  invalid?: () => boolean
}

/** Read it in the template: every property is derived from the props at that moment. */
export interface FieldState {
  readonly controlId: string
  readonly labelId: string
  readonly hintId: string
  readonly errorId: string
  readonly hasHint: boolean
  readonly messages: readonly string[]
  readonly invalid: boolean
  /** Ids of the hint and the error while they are rendered. */
  readonly describedBy: string | undefined
}

/** What a labelled control derives from its `id`, `hint`, `error` and `invalid` props. */
export const useFieldState = (options: FieldStateOptions): FieldState => {
  const id = useSoraId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`

  const messages = computed<readonly string[]>(() => {
    const error = options.error?.()
    if (!error) return []
    return typeof error === 'string' ? [error] : error.filter(Boolean)
  })
  const hasHint = (): boolean => Boolean(options.hint())
  const hasError = (): boolean => messages.value.length > 0

  return {
    labelId: `${id}-label`,
    hintId,
    errorId,
    get controlId() {
      return options.id() ?? `${id}-control`
    },
    get hasHint() {
      return hasHint()
    },
    get messages() {
      return messages.value
    },
    get invalid() {
      return hasError() || Boolean(options.invalid?.())
    },
    get describedBy() {
      return mergeIds(hasHint() && hintId, hasError() && errorId)
    },
  }
}
