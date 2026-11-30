---
'@your-scope/ui': minor
'@your-scope/theme': minor
---

Initial release.

- `@your-scope/ui`: 44 components written for Vue Vapor mode (Vue 3.6.0-rc.17), a Formisch and
  Valibot forms integration (`@your-scope/ui/forms`), a petite-vue-i18n adapter with English,
  Japanese and pseudo-locale messages (`@your-scope/ui/i18n`), a compiled stylesheet that
  works with and without Tailwind CSS v4, and runtime theming helpers (`@your-scope/ui/theme`).
  The pickers (`SoraSelect`, `SoraDateInput`, `SoraCombobox`, `SoraInput` suggestions) open the
  Sora dropdown, or with `native` (or `defaults.control.native`) the platform's own picker in
  Sora's styles.
- `@your-scope/theme`: palettes, `defineSoraConfig`, the token resolver and the contrast audit behind
  the design system.
