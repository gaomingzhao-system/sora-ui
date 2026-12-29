/**
 * Measures what the library costs an application, from the packed artifact.
 *
 * Every figure is produced by building a tiny application against the
 * tarball-installed package in .artifacts/consumers/basic (run
 * `pnpm verify:consumer` first) and gzipping the emitted files:
 *
 *   baseline        a Vapor app with no library import (the Vue runtime)
 *   button + card   the same app using SoraButton and SoraCard
 *   -> incremental  the difference: the budgeted number
 *   every export    an app that keeps every export of the core entry
 *   styles.css      the compiled stylesheet
 *
 *   node scripts/measure-bundle.ts          print the table, fail over budget
 *   node scripts/measure-bundle.ts --json   also write .artifacts/bundle-report.json
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { bundleSize, keeping, type Bundle } from './bundle.ts'
import { artifacts, consumerDir, gzipSize, kib, root } from './shared.ts'

/** Budgets from the specification: engineering targets, enforced here. */
const BUDGET = {
  buttonCardIncrementalGzip: 10 * 1024,
  stylesheetGzip: 35 * 1024,
}

const app = `${consumerDir}/basic`
if (!existsSync(`${app}/node_modules/@your-scope/ui`)) {
  console.error('The basic consumer is not installed. Run `pnpm verify:consumer` first.')
  process.exit(1)
}

const work = `${app}/.measure`
// Bundled the way the consumer bundles itself: its Vite configuration has the Vapor plugin and the production defines.
const measure = (name: string, bundle: Bundle): ReturnType<typeof bundleSize> =>
  bundleSize(`${work}/${name}`, `${app}/vite.config.ts`, bundle)

const [baseline, buttonCard, everything] = await Promise.all([
  measure('baseline', {}),
  measure('button-card', {
    app: `<script setup lang="ts" vapor>
import { ref } from 'vue'
import { SoraButton, SoraCard } from '@your-scope/ui'
const count = ref(0)
</script>
<template>
  <SoraCard title="Title"><p>{{ count }}</p><template #footer><SoraButton @click="count++">Increment</SoraButton></template></SoraCard>
</template>
`,
  }),
  measure('every-export', keeping('* as ui')),
])
await rm(work, { recursive: true, force: true })

const css = await readFile(`${root}packages/ui/dist/styles.css`)
const stylesheet = { raw: css.length, gzip: gzipSize(css) }

const incremental = buttonCard.gzip - baseline.gzip
const rows: [string, string, string][] = [
  ['baseline (Vue Vapor runtime)', kib(baseline.raw), kib(baseline.gzip)],
  ['SoraButton + SoraCard app', kib(buttonCard.raw), kib(buttonCard.gzip)],
  ['-> incremental (budget 10 KiB)', kib(buttonCard.raw - baseline.raw), kib(incremental)],
  ['every core export', kib(everything.raw - baseline.raw), kib(everything.gzip - baseline.gzip)],
  ['styles.css (budget 35 KiB)', kib(stylesheet.raw), kib(stylesheet.gzip)],
]
const width = Math.max(...rows.map((row) => row[0].length))
console.log(`${'JavaScript / CSS'.padEnd(width)}  ${'minified'.padStart(11)}  ${'gzip'.padStart(11)}`)
for (const [label, raw, gzip] of rows)
  console.log(`${label.padEnd(width)}  ${raw.padStart(11)}  ${gzip.padStart(11)}`)

if (process.argv.includes('--json')) {
  await mkdir(artifacts, { recursive: true })
  await writeFile(
    `${artifacts}/bundle-report.json`,
    `${JSON.stringify({ budget: BUDGET, baseline, buttonCard, incrementalGzip: incremental, everyExport: everything, stylesheet }, null, 2)}\n`,
  )
}

const over: string[] = []
if (incremental > BUDGET.buttonCardIncrementalGzip) {
  over.push(
    `Button/Card incremental JavaScript is ${kib(incremental)} gzip (budget ${kib(BUDGET.buttonCardIncrementalGzip)})`,
  )
}
if (stylesheet.gzip > BUDGET.stylesheetGzip) {
  over.push(`styles.css is ${kib(stylesheet.gzip)} gzip (budget ${kib(BUDGET.stylesheetGzip)})`)
}
if (over.length > 0) {
  for (const line of over) console.error(`over budget: ${line}`)
  process.exit(1)
}
