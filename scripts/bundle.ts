/** Builds small applications against an installed copy of the library and measures their JavaScript. */
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { build } from 'vite'
import { gzipSizeOfFiles } from './shared.ts'

export interface Bundle {
  /** The entry module. Default: mount `app`. */
  main?: string
  /** The root component. Default: a counter that uses nothing from the library. */
  app?: string
}

const INDEX = `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>measure</title></head><body><div id="app"></div><script type="module" src="./main.ts"></script></body></html>\n`

const MAIN = `import { createVaporApp } from 'vue'
import App from './App.vue'
createVaporApp(App).mount('#app')
`

const COUNTER = `<script setup lang="ts" vapor>
import { ref } from 'vue'
const count = ref(0)
</script>
<template>
  <section><h2>Title</h2><p>{{ count }}</p><button type="button" @click="count++">Increment</button></section>
</template>
`

/** The counter, plus everything `imported` (an import clause) brings in. */
export const keeping = (imported: string): Bundle => ({
  // Referencing the binding from the global object keeps it, used or not.
  main: `import ${imported} from '@your-scope/ui'\n${MAIN};(globalThis as { __kept?: unknown }).__kept = ${imported.replace(/^\* as /, '')}\n`,
})

/**
 * Build `bundle` in `directory`, which must be inside an application that has
 * the library and Vue installed, and return the size of the emitted scripts.
 */
export const bundleSize = async (
  directory: string,
  configFile: string,
  { main = MAIN, app = COUNTER }: Bundle,
): Promise<{ raw: number; gzip: number; files: number }> => {
  await rm(directory, { recursive: true, force: true })
  await mkdir(directory, { recursive: true })
  await Promise.all([
    writeFile(`${directory}/index.html`, INDEX),
    writeFile(`${directory}/main.ts`, main),
    writeFile(`${directory}/App.vue`, app),
  ])
  await build({ root: directory, configFile, logLevel: 'error' })
  return gzipSizeOfFiles(`${directory}/dist`, '.js')
}
