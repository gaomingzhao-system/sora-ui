# Compatibility

What the library requires, what was verified, and the limitations that are known. Everything in the
"Verified" sections was actually run, on 29 December 2026.

## Vue

- **Exactly `vue@3.6.0-rc.21`.** Vapor mode is a release candidate. Compiled Vapor output is tied to
  the runtime that executes it, so the peer dependency is an exact version, not a range. Moving to a
  newer Vue means rebuilding and re-running the whole verification, starting with
  `tests/browser/compat`.
- **Vapor applications.** The library is written for, and tested in, applications created with
  `createVaporApp`. Using the components inside a virtual-DOM application through Vue's interop
  plugin was **not tested** and is not claimed.
- **No server-side rendering claim.** Nothing was tested with SSR or hydration. Several components
  call browser APIs when they mount (`showModal()`, `showPopover()`, `ResizeObserver`), and
  generated ids are not coordinated between server and client.
- A bundler must resolve `vue` to its bundler entry (the one that re-exports the Vapor runtime) and
  compile Vapor SFCs: Vite with `@vitejs/plugin-vue` 6 does. In Node, `vue` resolves to its CommonJS
  build, which has no Vapor runtime; that is why components are tested only in browsers.

### The compatibility milestone

Before any component was written, a fixture proved each feature the components depend on, in a real
browser, as pure Vapor ([`tests/fixtures/compat`](../tests/fixtures/compat),
`tests/browser/compat`, 18 tests): reactive props with destructured defaults; default, named and
scoped slots; typed `defineModel`; `useTemplateRef` with `defineExpose`; attribute and listener
passthrough, conditional rendering and cleanup; Formisch field state with blur and submit validation
and an awaited submission; petite-vue-i18n locale switching; native dialog and popover lifecycles;
and the wrapper patterns (attribute routing, function refs, generic components, typed
provide/inject, dynamic elements). The same fixture was built with tsdown (JavaScript and
declarations) and consumed from a packed tarball.

## Browsers

The stylesheet and the overlays use current platform features without fallbacks or polyfills:

| Feature                                                                           | Used for                                                                           | Without it                                                                                                                  |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| CSS anchor positioning (`anchor-name`, `position-area`, `position-try-fallbacks`) | placing popovers, menus, tooltips and the combobox list                            | popups open, but are not placed next to their trigger                                                                       |
| Popover API (`popover`, `showPopover()`)                                          | popovers, menus, tooltips, combobox, toasts                                        | those components do not work                                                                                                |
| `<dialog>`: `showModal()`, `requestClose()`, `closedby`                           | dialog and modal sheet (`closedby` is optional: the script states the same policy) | dialog and sheet do not work; without `requestClose()`, Escape does not close them                                          |
| `light-dark()`, `color-mix()`, OKLCH                                              | every colour token                                                                 | no colours                                                                                                                  |
| Cascade layers, CSS nesting, `:has()`, logical properties, container queries      | the whole stylesheet                                                               | broken layout                                                                                                               |
| `@starting-style`, `transition-behavior: allow-discrete`                          | entry and exit transitions of overlays                                             | overlays appear without a transition                                                                                        |
| `field-sizing: content`                                                           | auto-growing `SoraTextarea`                                                        | the textarea keeps its `rows` height                                                                                        |
| `<details name>`, `::details-content`, `interpolate-size`                         | the accordion (exclusive groups, animated height)                                  | items open without animation; without `name`, several can be open at once                                                   |
| `:open`                                                                           | dialog entry transitions, the accordion chevron                                    | dialogs appear without a transition; the chevron does not turn                                                              |
| `reading-flow`                                                                    | focus order of a narrow card footer that stacks in reverse                         | focus follows the DOM order instead of the visual order                                                                     |
| `popover="hint"`, `popovertarget`                                                 | tooltips; native invokers for popovers and menus                                   | tooltips behave as manual popovers; triggers do not open their popover (every browser with anchor positioning has invokers) |
| Web Animations, `linear()` easing                                                 | sheets, springs                                                                    | sheets jump to their snap points                                                                                            |

In practice this means current Chromium-based browsers, and Firefox and Safari releases recent enough
to ship anchor positioning. Check the features above against your support matrix before adopting the
library; there is no legacy mode.

### Verified

- **Chromium** (Chrome for Testing 159, headless, Linux): the complete Vitest Browser Mode suite and
  the complete Playwright suite (gallery and packed consumers).
- **Chromium, Firefox and WebKit in CI** (Playwright 1.66.1's builds: Chromium 161, Firefox 162,
  WebKit 27.2; headless, GitHub's `ubuntu-latest`): the Playwright gallery suite passes in all three,
  axe included. Tests that depend on engine specifics are marked: Tab reaching buttons and links is
  an operating system setting in WebKit, forced colours are not implemented in WebKit, and
  coarse-pointer emulation needs Chromium.

### Not verified

- **Firefox and WebKit outside CI.** The component tests (Vitest Browser Mode) run in Chromium only,
  and Firefox and WebKit could not be run where this was developed. No released Firefox or Safari on
  macOS or Windows was used.
- **Mobile browsers and real devices.**
- **Screen readers** and other assistive technology: see [accessibility.md](./accessibility.md).

## TypeScript

- The project is type-checked with the TypeScript 7.1.2 native engine through
  `typescript-native-bridge` (see [dependencies.md](./dependencies.md)). The published declarations
  are ordinary `.d.ts` files; `pnpm check:package` type-checks every entry standalone and
  `pnpm test:types` runs the type tests against them.
- Applications need **vue-tsc 3.4.2 or newer**. Older versions do not know how these declarations describe
  a component, and find none of its exposed methods on a template ref (tested from 3.3.14 to 3.4.5).
- Applications that use `vueCompilerOptions.strictTemplates` need
  `"dataAttributes": ["data-*"]` (so `data-*` attributes are accepted on components) and
  `"skipLibCheck": true` (Vue 3.6.0-rc.21's own declarations do not pass
  `exactOptionalPropertyTypes`).
- `vue-tsc` declares a component as `DefineVaporComponent`, and one with a type parameter
  (`SoraSelect`, `SoraTable`) as a function that returns a `VNode`, which says nothing about the runtime
  code. For the props of a component use the type exported with it (`SoraButtonProps`), not
  `Parameters<typeof SoraButton>[0]`.

## Known toolchain issues

Each of these was reproduced and has a workaround in the repository. They are tied to the pinned
versions and should be re-checked on every update.

1. **vue-tsc types templates against the classic component instance.** In a Vapor template `$el`,
   `$refs`, `$parent` and `$root` type-check but are undefined at run time. `pnpm check:vapor`
   rejects them.
2. **`getCurrentInstance()` returns `null` in Vapor components.** Nothing in the library uses it
   (Oxlint bans the import); libraries that rely on it need checking. petite-vue-i18n's global scope
   works; the adapter uses only the instance's global composer.
3. **Attributes on a component without a single, permanent root.** A component with several roots drops
   them, with an "extraneous attributes" warning. A lone `v-if` root receives them, but with a template
   comment next to it the development build still warns while nothing is rendered. Such components bind
   `$attrs` explicitly (`SoraAlert`, `SoraFormErrorSummary`, `SoraToastProvider`, the overlays).
4. **Formisch 1.2.0 assigns errors to every field on any validation.** The forms integration decides
   when a field shows them (see [forms.md](./forms.md)). Formisch's own `Form` and `Field` components
   are virtual-DOM SFCs and are not used.
5. **petite-vue-i18n from 11.4.28 on keeps `createVNode` in every bundle**, so it is pinned to 11.4.27
   (see [dependencies.md](./dependencies.md)).
6. **A second copy of some `@vue/*` packages (3.5) is installed.** They are build-time internals
   of `vue-tsc` and `unplugin-vue`. `pnpm check:vapor` verifies that a production bundle contains one
   copy of each runtime package and no virtual-DOM renderer.
7. **Lightning CSS 1.33 can lose a rule**
   ([issue 1235](https://github.com/parcel-bundler/lightningcss/issues/1235)). In
   `a{&:checked{b}&:checked{c}&:focus{b}&:focus{c}&:hover{d}}` it joins the first four rules and then,
   in about 1 of 128 processes, takes the next one for a duplicate of itself. That is what
   `@apply checked:b checked:c focus:b focus:c` compiles to, and some builds of `styles.css` had no
   focus ring on checkboxes and radio buttons. `scripts/build-styles.ts` joins such rules beforehand.
8. **Playwright's Firefox: an aria snapshot followed by an axe scan crashes the content process**
   (found with Playwright 1.65.1 and Firefox 159; not re-checked since). On the forms page after an
   empty submission, `locator.ariaSnapshot()` of the page and then axe's scan end in "Page crashed", in
   every attempt, while the axe scan alone passes; Chromium and WebKit are not affected. `expect()`
   renders such a snapshot by itself while it retries on an element that does not exist yet, so a test
   that waited for the asynchronously rendered error summary with `expect(...).toBeVisible()` crashed.
   Narrowed down in CI (a separately launched browser, tracing on or off, with and without the test's
   other steps); the cause inside Firefox is not known, since the browser reports only "Page crashed".
   Workaround: wait for content that appears asynchronously with `locator.waitFor()` before a scan,
   then assert as before (`tests/e2e/gallery/forms.spec.ts`, `expectNoAxeViolations`).
   The reverse order crashes too, and more narrowly: after an axe scan, computing the accessible name
   of a `<button>` whose `aria-labelledby` points back at the `<label for>` that already labels it
   ends in "Page crashed" (reproduced locally with Playwright's Firefox; Chromium is not affected).
   The dropdown-mode `SoraSelect` and `SoraDateInput` buttons are therefore named by their
   `<label for>` alone, which is also all a labelable button needs.

## Verified results

Measured on the commit this document belongs to (`pnpm build` first):

| Check                  | Result                                                                                                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`            | Oxlint and Oxfmt clean                                                                                                                                                                                     |
| `pnpm typecheck`       | theme, ui, gallery, tests, unit, e2e and tooling projects pass                                                                                                                                             |
| `pnpm check:vapor`     | 107 SFCs carry the marker and compile to `defineVaporComponent`; 77 built modules import no VDOM helper; the gallery's production graph (99 modules) has one copy of each Vue package and no VDOM renderer |
| `pnpm check:locales`   | library 65 keys × 3 locales, gallery 296 keys × 3 locales                                                                                                                                                  |
| `pnpm test:unit`       | 84 tests pass                                                                                                                                                                                              |
| `pnpm test:browser`    | 358 tests pass in Chromium (48 of them for the sheet)                                                                                                                                                      |
| `pnpm test:types`      | 43 negative cases hold against the sources and against the built declarations                                                                                                                              |
| `pnpm test:e2e`        | locally (Chromium): 63 gallery and 13 consumer tests pass, 5 opt-in visual tests skipped. CI runs the gallery suite in Chromium, Firefox and WebKit and the consumers in Chromium                          |
| `pnpm check:package`   | 57 export subpaths; 54 entries isolated; 55 declaration entries type-check standalone; publint clean                                                                                                       |
| `pnpm verify:consumer` | both applications install the tarballs, type-check, build and pass their browser tests                                                                                                                     |
| `pnpm measure:bundle`  | see below                                                                                                                                                                                                  |

### Bundle sizes

Measured by [`scripts/measure-bundle.ts`](../scripts/measure-bundle.ts): applications built with Vite
against the packed tarball, minified, gzip level 9.

| Measurement                                       | Minified   | gzip      | Budget       |
| ------------------------------------------------- | ---------- | --------- | ------------ |
| Baseline: Vue Vapor runtime, empty app            | 43.64 KiB  | 16.51 KiB |              |
| App with `SoraButton` and `SoraCard`              | 60.50 KiB  | 22.42 KiB |              |
| **Incremental cost of `SoraButton` + `SoraCard`** | 16.86 KiB  | 5.90 KiB  | under 10 KiB |
| Every core export, incremental                    | 155.94 KiB | 49.62 KiB |              |
| **`styles.css`**                                  | 89.71 KiB  | 13.55 KiB | under 35 KiB |

Both budgets are enforced by `pnpm measure:bundle`. `styles.css` targets current engines, so it
carries no colour-mix or `@property` fallbacks. How the sizes changed, and why, is in
[benchmark.md](./benchmark.md).
