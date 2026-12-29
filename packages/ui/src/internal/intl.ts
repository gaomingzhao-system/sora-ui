/**
 * `Intl` objects are expensive to construct and cheap to use, so each one is
 * created once per locale and options and shared by every component.
 */
const cached = <Options, T>(create: (locale: string | undefined, options: Options | undefined) => T) => {
  const instances = new Map<string, T>()
  return (locale?: string, options?: Options): T => {
    const key = `${locale ?? ''} ${options ? JSON.stringify(options) : ''}`
    let instance = instances.get(key)
    if (instance === undefined) {
      instance = create(locale, options)
      instances.set(key, instance)
    }
    return instance
  }
}

export const numberFormat = /* @__PURE__ */ cached(
  (locale, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, options),
)

export const dateFormat = /* @__PURE__ */ cached(
  (locale, options?: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options),
)

export const collator = /* @__PURE__ */ cached(
  (locale, options?: Intl.CollatorOptions) => new Intl.Collator(locale, options),
)
