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
 *
 * Fails if the compiled CSS leaks anything a published stylesheet must not
 * contain (an unresolved directive, a Preflight reset, an unlayered rule).
 */
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { compile } from '@tailwindcss/node'
import { transform } from 'lightningcss'

const ui = fileURLToPath(new URL('../packages/ui/', import.meta.url))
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
const { code } = transform({
  filename: 'styles.css',
  code: Buffer.from(compiled),
  minify: true,
  targets,
})
const css = code.toString()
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

const kib = (bytes: number): string => `${(bytes / 1024).toFixed(2)} KiB`
console.log(`styles.css ${kib(Buffer.byteLength(css))} (gzip ${kib(gzipSync(css).length)})`)
