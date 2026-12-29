/**
 * Compiles the library stylesheet with Tailwind CSS v4 and ships the Tailwind
 * integration file next to it.
 *
 *   dist/styles.css     compiled, minified, works without Tailwind in the consumer
 *   dist/tailwind.css   optional `@theme` mapping for Tailwind hosts (uncompiled on purpose)
 *
 * The output targets current engines only: Tailwind's compatibility polyfills
 * (colour-mix fallbacks, the `@property` fallback layer) are off, and Lightning
 * CSS minifies without lowering anything the targets support natively, so
 * nesting, `light-dark()`, `@starting-style` and friends ship as written.
 * Tailwind's own variables ship only where they do something.
 *
 * Fails if the compiled CSS leaks anything a published stylesheet must not
 * contain (an unresolved directive, a Preflight reset, an unlayered rule).
 */
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { compile } from '@tailwindcss/node'
import { transform } from 'lightningcss'
import { gzipSize, kib, root } from './shared.ts'

const ui = `${root}packages/ui/`
const input = `${ui}src/styles/index.css`
const output = `${ui}dist/styles.css`

/** Lightning CSS encodes a browser version as major << 16 | minor << 8. */
const version = (major: number, minor = 0): number => (major << 16) | (minor << 8)

/** Current evergreen engines. Nothing older is a target, so nothing is downlevelled. */
const targets = {
  chrome: version(140),
  edge: version(140),
  firefox: version(145),
  safari: version(26),
  ios_saf: version(26),
}

/** Read by the `text-*` utilities of a Tailwind host, which keep a component's line height and weight. */
const READ_BY_HOSTS = ['--tw-leading', '--tw-font-weight', '--tw-tracking']

/** Lightning CSS does not take back the `null`s in the tokens it hands out. */
const withoutNulls = <T>(tokens: T): T =>
  JSON.parse(JSON.stringify(tokens, (_, value: unknown) => value ?? undefined)) as T

/**
 * Minify the compiled stylesheet, without the Tailwind variables it has no use for.
 *
 * Utilities on one element combine through `--tw-*` variables. A variable that
 * nothing reads does nothing, and one that nothing in here sets always has its
 * initial value: the former are dropped, the latter inlined, and `@property`
 * rules ship only for the rest.
 */
const minify = (stylesheet: string): Uint8Array => {
  const names = (pattern: RegExp): Set<string> =>
    new Set(Array.from(stylesheet.matchAll(pattern), ([, name = '']) => name))
  const set = names(/(--tw-[\w-]+):/g)
  const read = names(/var\((--tw-[\w-]+)/g).union(new Set(READ_BY_HOSTS))
  const initial = new Map(
    Array.from(
      stylesheet.matchAll(/@property (--tw-[\w-]+) \{[^}]*initial-value: ([^;]+);/g),
      ([, name = '', value = '']) => [name, value] as const,
    ),
  )
  const isUnread = (name: string): boolean => name.startsWith('--tw-') && !read.has(name)
  const isUnset = (name: string): boolean => name.startsWith('--tw-') && !set.has(name)

  const code = stylesheet
    // `@apply checked:a checked:b` compiles to two `&:checked` rules in a row. Lightning CSS 1.33
    // would join them itself, and then can lose the rule after them, in about 1 of 128 builds
    // (https://github.com/parcel-bundler/lightningcss/issues/1235).
    // Two `@font-face` rules are two fonts.
    .replaceAll(/(?<=\n( *)((?!@font-face)[^\s{}][^\n{}]*) \{[^{}]*)\n\1\}\n\1\2 \{/g, '')
    // A layer that is always empty adds nothing to a list of shadows.
    .replaceAll(/var\((--tw-[\w-]+)\), /g, (layer: string, name: string) =>
      isUnset(name) && initial.get(name) === '0 0 #0000' ? '' : layer,
    )
  return transform({
    filename: 'styles.css',
    code: Buffer.from(code),
    minify: true,
    targets,
    visitor: {
      Rule: { property: ({ value: { name } }) => (isUnread(name) || isUnset(name) ? [] : undefined) },
      Declaration: { custom: ({ name }) => (isUnread(name) ? [] : undefined) },
      // On exit: the variables in a fallback come first.
      VariableExit: ({ name: { ident }, fallback }) => {
        if (!isUnset(ident)) return undefined
        const value = initial.get(ident)
        return value === undefined ? withoutNulls(fallback ?? []) : { raw: value }
      },
    },
  }).code
}

const compiler = await compile(await readFile(input, 'utf8'), {
  base: dirname(input),
  from: input,
  onDependency: () => {},
  // `Polyfills.None`: an ambient const enum, which `verbatimModuleSyntax` cannot reference.
  polyfills: 0,
})
// `source(none)`: the stylesheet is built from its own rules, never from scanned candidates.
const compiled = compiler.build([])
// In an arbitrary value `_` means a space: an unescaped `[…var(--_x)…]` turns into `var(-- x)`.
const mangled = compiled.match(/var\(--\s[^)]*\)/)
if (mangled) {
  console.error(`styles: mangled custom property ${mangled[0]} (escape "_" as "\\_" inside […] values)`)
  process.exit(1)
}
const css = Buffer.from(minify(compiled)).toString()
await writeFile(output, css)
await copyFile(`${ui}src/styles/tailwind.css`, `${ui}dist/tailwind.css`)

const problems: string[] = []
for (const directive of [
  '@apply',
  '@theme',
  '@utility',
  '@custom-variant',
  '@source',
  '@variant',
  '@import',
]) {
  if (css.includes(directive)) problems.push(`unresolved Tailwind directive ${directive}`)
}
for (const fn of ['--spacing(', '--alpha(', '--theme(']) {
  if (css.includes(fn)) problems.push(`unresolved ${fn}) function`)
}
// Tailwind-generated custom properties need their @property registration alongside.
for (const [, name] of css.matchAll(/(--tw-[\w-]+)\s*:/g)) {
  if (name && !css.includes(`@property ${name}`)) problems.push(`${name} is used without its @property rule`)
}
// A global reset must never slip in; scoped `:where(:root, :host)` tokens are fine.
if (/(^|[{};])\s*(\*|html|body)\s*[,{]/.test(css)) {
  problems.push('global element selector (Preflight-style reset) found')
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`styles: ${problem}`)
  process.exit(1)
}

console.log(`styles.css ${kib(Buffer.byteLength(css))} (gzip ${kib(gzipSize(css))})`)
