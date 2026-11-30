---
name: sora-ui
description: Conventions for working in the Sora UI repository (a Vue 3.6 Vapor component library styled with Tailwind CSS v4). Use for any change to packages/ui or packages/theme components, styles, tokens, locales, tests or docs; when adding or changing a component, its CSS, a picker's native/dropdown mode, or when running the repository's checks.
---

# Sora UI

A Vapor-only Vue component library (`@your-scope/ui`) plus its design-system config package
(`@your-scope/theme`). Read the generic skills for background (`vue-skilld` for Vue 3.6 and
Vapor, `tailwind-css`, `vitest`, `accessibility`); this skill holds what is specific to this
repository. `docs/architecture.md` is the long-form reference.

## Environment

- Node `26.13.1` (`.node-version`) and pnpm 12. If `node --version` is older, a matching Node must
  be put first on `PATH` before any `pnpm` command.
- Browser tests and e2e need a Chromium: `SORA_CHROMIUM_PATH=/path/to/chromium`, and
  `SORA_E2E_BROWSERS=chromium` to limit Playwright to it.

## Hard rules

- Every SFC is `<script setup lang="ts" vapor>`. No `h()`, no `defineComponent`, no Options API,
  no `getCurrentInstance()`; `oxlint` blocks the VDOM APIs and `pnpm check:vapor` proves it.
- Props are type-based and destructured; boolean props that must fall back to a provider default
  are destructured as `= undefined` (that opts out of Vue's absent-means-false casting).
- Templates carry semantic classes (`sora-*`) and `data-*` attributes only, never utility classes:
  the compiled `styles.css` must work without Tailwind.
- Left-to-right only: no `dir`, no `:dir()` rules, no RTL locales.
- Attributes route through `useControl()`: `class`/`style` to the root, everything else (and
  `controlAttrs`, e.g. Formisch's `field.props`) to the native control.

## Styling (Tailwind CSS v4.3 authoring)

- Files: `packages/ui/src/styles/` (`index.css` entry and library-only theme keys,
  `utilities.css` library-only `@utility`/`@custom-variant`, `components/*.css` per family in
  `@layer components.sora`, `motion.css`, `reset.css`). `tailwind.css` is the public host
  integration: only add a key there when hosts should get the utility too.
- Write rules with `@apply` utilities and variants: `hover:`, `open:`, `starting:`,
  `forced-colors:`, `pointer-coarse:`, `motion-reduce:`, `@max-[26rem]:`, and the library ones
  `interactive:` and `transparency-reduce:`. Prefer the logical utilities (`inline-*`,
  `min-block-*`, `pbs-*`, `mbe-*`, `inset-s-*`).
- Colours: tokens via `bg-sora-surface`, `text-sora-muted`, `border-sora-border-strong`...; the
  component's own intent (set per `[data-color]`) via `bg-intent`, `text-on-intent`,
  `hover:bg-intent-hover`, `border-intent-border`, `bg-intent-soft`.
- Shared patterns already exist: `sora-title`, `sora-description`, `sora-hint`,
  `sora-control-surface`, `sora-control-invalid`, `sora-control-disabled`, `sora-focus-ring`
  (`-flush`, `-inset`), `sora-material`, `sora-knob`.
- Inside a `[…]` arbitrary value `_` means a space: write private properties as `var(--\_h)`
  there (the `(--_h)` shorthand needs no escape). The build fails on a mangled name.
- `@apply border-0` keeps `border-style: solid`; use `border-none` where the style must be `none`
  (an `<hr>`).
- Plain declarations are fine for anchor positioning, vendor pseudo-elements and multi-curve
  `transition` shorthands.
- `scripts/build-styles.ts` compiles with Tailwind's polyfills off and Lightning CSS targeting
  current engines; it fails on unresolved directives, global resets and unlayered rules.

## Pickers: `native` versus the Sora dropdown

`SoraSelect`, `SoraDateInput`, `SoraCombobox` and `SoraInput` (with `suggestions`) take `native`,
defaulting to the provider's `defaults.control.native` (false).

- Dropdown mode builds on the internal `components/inputs/internal/SoraListbox.vue` (a manual
  popover listbox with `aria-activedescendant`) or, for dates, `SoraCalendar.vue` inside
  `SoraPopover`'s `custom-trigger` slot.
- A dropdown picker still takes part in forms: a hidden native control (`aria-hidden`,
  `tabindex="-1"`, `data-sora-control="<visible id>"`) receives `name`, `form`, `autocomplete`,
  `required`, `min`/`max`, and the visible button dispatches `input` and `change`.
- Native mode is the platform control in Sora's styles (`SoraSelect` uses
  `appearance: base-select`, so `::picker(select)` is styled like the dropdown).

## Adding or changing a component

1. The SFC in `packages/ui/src/components/<category>/` with doc comments on every prop, emit and
   slot (the docs generator reads them).
2. Its entry in `packages/ui/src/components.manifest.ts` (summary, attrs, keyboard, a11y,
   styling); exports in `src/index.ts`. The exports map is synced from the manifest.
3. Styles in the matching `styles/components/*.css`.
4. New messages in `src/locales/en.ts` and `ja.ts` (the pseudo-locale is derived).
5. Tests: a harness in `tests/browser/harness/` and assertions in `tests/browser/*.test.ts`
   (real browser, real stylesheet); pure logic in `tests/unit/`; type cases (including
   `@vue-expect-error` negatives) in `tests/types/`.
6. A demo in `apps/gallery/src/demos/`, then `pnpm docs:components` to regenerate
   `docs/components`.

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm check:vapor && pnpm check:locales
pnpm test:unit && pnpm test:browser && pnpm test:types
pnpm build && pnpm check:package && pnpm docs:components --check
SORA_E2E_BROWSERS=chromium pnpm test:e2e
```

For style changes, compare the built gallery before and after with screenshots (light and dark,
desktop and phone, and open overlays): a pure refactor should be pixel-identical.
