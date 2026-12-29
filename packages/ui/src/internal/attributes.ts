type Attrs = Readonly<Record<string, unknown>>

/** Join id references (for `aria-describedby`/`aria-labelledby`) without losing any. */
export const mergeIds = (...ids: readonly unknown[]): string | undefined => {
  const seen = new Set<string>()
  for (const value of ids) {
    if (typeof value !== 'string') continue
    for (const id of value.split(/\s+/)) if (id) seen.add(id)
  }
  return seen.size > 0 ? [...seen].join(' ') : undefined
}

/**
 * A dropdown picker is two elements: the visible control, and a hidden native
 * one that takes part in the form (submission, validation, autofill). This
 * splits the caller's attributes between them (a button cannot be `readonly`,
 * and a read-only native control is not validated). `form` is `undefined` when the
 * field takes no part in a form, so the hidden control is not needed;
 * `validated` says that it has a constraint (`required`, `min`, ...).
 */
export const splitFormAttrs = (
  attrs: Attrs,
  validated: boolean,
): { visible: Attrs; form: Attrs | undefined } => {
  const { name, form, autocomplete, readonly, ...visible } = attrs
  const takesPart = validated || name != null || form != null || autocomplete != null
  return { visible, form: takesPart ? { name, form, autocomplete, readonly } : undefined }
}

/** Remove keys that the component binds itself, so a caller cannot clobber them. */
export const omitKeys = <T extends Attrs, K extends string>(attrs: T, keys: readonly K[]): Omit<T, K> => {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(attrs)) {
    if (!(keys as readonly string[]).includes(key)) result[key] = value
  }
  return result as Omit<T, K>
}

/** Call several handlers for one event, in order (caller's handlers are never overwritten). */
export const composeHandlers =
  <E>(...handlers: readonly (((event: E) => void) | undefined | null)[]): ((event: E) => void) =>
  (event) => {
    for (const handler of handlers) handler?.(event)
  }
