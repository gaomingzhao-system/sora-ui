# Contributing

[architecture.md](./architecture.md) explains how the repository is put together and why. This page is
the practical part: what you need, the rules the checks enforce, and the steps for a change.

## Environment

- **Node 26.13.1** (`.node-version`) and **pnpm 12** (`packageManager`). The scripts are TypeScript
  files that Node runs directly, so an older Node fails at the first one.
- **A browser** for the component and end-to-end tests: `pnpm exec playwright install chromium`, or a
  Chromium you already have through `SORA_CHROMIUM_PATH`. `SORA_E2E_BROWSERS=chromium` limits the
  end-to-end tests to it.

## Rules for components

- Every SFC is `<script setup lang="ts" vapor>`: no `h()`, no `defineComponent`, no Options API, no
  `getCurrentInstance()`. Oxlint blocks the virtual-DOM APIs and `pnpm check:vapor` proves the result.
- Props are a type and are destructured. A boolean prop that falls back to a provider default is
  destructured as `= undefined`, which opts it out of Vue's "absent means `false`".
- Templates carry `sora-*` classes and `data-*` attributes, never utility classes: `styles.css` has to
  work without Tailwind.
- A control routes attributes through `useControl()`: `class` and `style` to the root, everything else
  (and `controlAttrs`, for example Formisch's `field.props`) to the native control. Its hint, error and
  ids come from `useFieldState()`.
- A dropdown list comes from `useListbox()` and `SoraListbox`, and is created when it opens for the
  first time.
- Vapor writes `false` as `"false"` and removes an attribute for `undefined`: `:aria-expanded="open"`
  where "no" is worth saying, `:aria-busy="loading || undefined"` where it is not.
- Left-to-right only: no `dir`, no `:dir()` rules, no right-to-left locales.

## Styles

The files are in `packages/ui/src/styles` ([what each is for](./architecture.md#styling)).

- Write rules with `@apply`, utilities and variants: `hover:`, `open:`, `starting:`, `forced-colors:`,
  `pointer-coarse:`, `motion-reduce:`, `@max-[26rem]:`, and the library's own `interactive:` and
  `transparency-reduce:`. Prefer the logical utilities (`inline-*`, `min-block-*`, `pbs-*`,
  `inset-s-*`). Plain declarations are for what has no utility: anchor positioning, vendor
  pseudo-elements, `transition` shorthands with several curves.
- Colours are tokens (`bg-sora-surface`, `text-sora-muted`), or the component's own intent, set by
  `data-color`: `bg-intent`, `text-on-intent`, `hover:bg-intent-hover`, `bg-intent-soft`.
- Shared patterns exist already: `sora-title`, `sora-description`, `sora-hint`,
  `sora-control-surface`, `sora-control-invalid`, `sora-control-disabled`, `sora-focus-ring`
  (`-flush`, `-inset`), `sora-material`, `sora-knob`.
- Inside a `[…]` value `_` means a space: write `var(--\_h)` there. The `(--_h)` shorthand needs no
  escape. The build fails on a mangled name.
- Remove a border with `border-0`. `border-none` sets one of Tailwind's internal variables, which then
  has to ship with its registration.
- `tailwind.css` is for host applications. Add a key there only when hosts should get the utility too.

## Adding or changing a component

1. The SFC in `packages/ui/src/components/<category>`, with a doc comment on every prop, event and slot:
   the component reference is generated from them.
2. Its entry in `packages/ui/src/components.manifest.ts` and its exports in `src/index.ts`, then
   `node scripts/sync-exports.ts`.
3. Styles in the matching file of `styles/components`.
4. New messages in `src/locales/en.ts` and `ja.ts` (the pseudo-locale is derived).
5. Tests: a harness in `tests/browser/harness` and assertions in `tests/browser`; pure logic in
   `tests/unit`; type cases, including ones that must fail, in `tests/types`.
6. A demo in `apps/gallery/src/demos`, then `pnpm docs:components`.
7. A changeset when users will notice (`pnpm changeset`).

## Before you push

CI runs all the checks in the [README](../README.md#commands). This is the part that finds most problems,
in under a minute:

```bash
pnpm lint && pnpm typecheck && pnpm check:vapor && pnpm check:locales && pnpm test:unit && pnpm test:browser
```

- **A style change:** compare screenshots of the built gallery before and after, in light and dark, at
  a phone and a desktop width, with overlays open. A refactor should not change a pixel.
- **A change meant to make something faster or smaller:** measure it with `pnpm benchmark`
  (see [benchmark.md](./benchmark.md)).
