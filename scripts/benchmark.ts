/**
 * Compares revisions of the library: what each one costs to ship, and how
 * fast it is in a real browser.
 *
 *   node scripts/benchmark.ts                      main (merge base) and the working tree
 *   node scripts/benchmark.ts 82964d9 03ba734 .    these commits and the working tree (`.`)
 *
 *   --vue <version>   rebuild every revision with this Vue version, so that only the library differs
 *   --rounds <n>      pages opened per revision for the timings (default 10; fewer than 5 compare nothing)
 *   --only size|speed run one half
 *
 * Every revision is built from its own sources and lockfile, packed as it
 * would be published, and installed in an application outside the workspace.
 * The applications are bundled by the same Vite with the same settings. A
 * commit is built once and kept in .artifacts/benchmark; the working tree is
 * rebuilt on every run.
 *
 * Timings are medians over pages: pages of all revisions take turns, so a
 * slow moment of the machine hits every column. The scenarios are in
 * tests/benchmark/main.ts. The report is printed as Markdown and written to
 * .artifacts/benchmark/report.json.
 */
import { existsSync } from 'node:fs'
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium, type Browser, type Page } from 'playwright'
import { build } from 'vite'
import { bundleSize, keeping, type Bundle } from './bundle.ts'
import { artifacts, gzipSize, kib, packPackages, root, run } from './shared.ts'

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { vue: { type: 'string' }, rounds: { type: 'string' }, only: { type: 'string' } },
})
const rounds = Number(flags.rounds ?? 10)
if (!(rounds > 0)) throw new Error(`--rounds ${flags.rounds} is not a number of pages`)
if (!['size', 'speed', undefined].includes(flags.only)) throw new Error('--only is size or speed')

const directory = `${artifacts}/benchmark`
/** Every application is bundled with the settings of the documented minimal consumer. */
const viteConfig = `${root}tests/fixtures/consumer-basic/vite.config.ts`

// ------------------------------------------------------------------ revisions
interface Revision {
  label: string
  /** Installed application of this revision. */
  app: string
  vue: string
  /** Bytes of the packed `@your-scope/ui` tarball. */
  packed: number
}

const git = (...args: string[]): string => run('git', args).trim()

/** Use one Vue version everywhere in a checkout: catalog, overrides and the library's own peer. */
const pinVue = async (checkout: string, version: string): Promise<void> => {
  const workspace = `${checkout}/pnpm-workspace.yaml`
  await writeFile(
    workspace,
    (await readFile(workspace, 'utf8')).replace(/^( +'?(?:vue|@vue\/compiler-sfc)'?: ).+$/gm, `$1${version}`),
  )
  const manifest = `${checkout}/packages/ui/package.json`
  await writeFile(manifest, (await readFile(manifest, 'utf8')).replace(/("vue": ")3[^"]+/, `$1${version}`))
}

/** Build and pack one revision, then install it in its own application. */
const prepare = async (argument: string): Promise<Revision> => {
  const working = argument === '.'
  const commit = working ? undefined : git('rev-parse', '--verify', `${argument}^{commit}`)
  const label = commit ? commit.slice(0, 7) : 'working tree'
  const name = [commit?.slice(0, 7) ?? 'worktree', ...(flags.vue ? [`vue-${flags.vue}`] : [])].join('-')
  const packages = `${directory}/packages/${name}`
  const app = `${directory}/apps/${name}`

  if (working || !existsSync(`${packages}/packed.json`)) {
    // The working tree is built in place, unless another Vue version is asked for.
    const isolated = !working || flags.vue !== undefined
    const checkout = isolated ? `${directory}/checkouts/${name}` : root
    if (isolated) {
      console.error(`building ${label}`)
      await rm(checkout, { recursive: true, force: true })
      await mkdir(checkout, { recursive: true })
      if (commit) {
        run('git', ['archive', '--format=tar', `--output=${checkout}.tar`, commit])
        run('tar', ['-xf', `${checkout}.tar`, '-C', checkout])
        await rm(`${checkout}.tar`)
      } else {
        for (const file of git('ls-files', '--cached', '--others', '--exclude-standard').split('\n')) {
          if (existsSync(`${root}${file}`)) await cp(`${root}${file}`, `${checkout}/${file}`)
        }
      }
      if (flags.vue) await pinVue(checkout, flags.vue)
      run('pnpm', ['install', flags.vue ? '--no-frozen-lockfile' : '--frozen-lockfile'], { cwd: checkout })
    }
    // By path and with its own package names: a commit may be older than the scope of this one.
    for (const project of ['theme', 'ui']) {
      run('pnpm', ['--filter', `./packages/${project}`, 'build'], { cwd: checkout })
    }
    const [theme, ui] = (await packPackages(checkout, packages)).map((entry) => ({
      name: entry.name,
      file: basename(entry.tarball),
    }))
    const manifest = await readFile(`${checkout}/packages/ui/node_modules/vue/package.json`, 'utf8')
    const { version } = JSON.parse(manifest) as { version: string }
    await writeFile(`${packages}/packed.json`, JSON.stringify({ theme, ui, vue: version }))
    if (isolated) await rm(checkout, { recursive: true, force: true })
  }

  const { theme, ui, vue } = JSON.parse(await readFile(`${packages}/packed.json`, 'utf8')) as {
    theme: { name: string; file: string }
    ui: { name: string; file: string }
    vue: string
  }
  const tarball = `${packages}/${ui.file}`

  await rm(app, { recursive: true, force: true })
  await cp(`${root}tests/benchmark`, app, { recursive: true })
  await writeFile(
    `${app}/package.json`,
    JSON.stringify({
      private: true,
      type: 'module',
      dependencies: { '@your-scope/ui': `file:${tarball}`, vue },
    }),
  )
  await writeFile(
    `${app}/pnpm-workspace.yaml`,
    `overrides:\n  '${theme.name}': file:${packages}/${theme.file}\n`,
  )
  run('pnpm', ['install', '--no-frozen-lockfile'], { cwd: app })
  return { label, app, vue, packed: (await stat(tarball)).size }
}

// ----------------------------------------------------------------------- size
const BUNDLES: Readonly<Record<string, Bundle>> = {
  'Button and Card': keeping('{ SoraButton, SoraCard }'),
  SoraInput: keeping('{ SoraInput }'),
  SoraSelect: keeping('{ SoraSelect }'),
  SoraCombobox: keeping('{ SoraCombobox }'),
  SoraDateInput: keeping('{ SoraDateInput }'),
  'All four field pickers': keeping('{ SoraInput, SoraSelect, SoraCombobox, SoraDateInput }'),
  'Every core export': keeping('* as ui'),
}

type Size = Readonly<{ raw: number; gzip: number }>

/** JavaScript a revision adds to an empty Vapor application, per import, and its stylesheet. */
const measureSize = async ({ app, packed }: Revision): Promise<Record<string, Size>> => {
  const empty = await bundleSize(`${app}/size/empty`, viteConfig, {})
  const css = await readFile(`${app}/node_modules/@your-scope/ui/dist/styles.css`)
  const sizes: Record<string, Size> = {
    'Vue Vapor runtime (empty application)': empty,
    'styles.css': { raw: css.length, gzip: gzipSize(css) },
  }
  for (const [name, bundle] of Object.entries(BUNDLES)) {
    const total = await bundleSize(
      `${app}/size/${name.toLowerCase().replaceAll(' ', '-')}`,
      viteConfig,
      bundle,
    )
    sizes[name] = { raw: total.raw - empty.raw, gzip: total.gzip - empty.gzip }
  }
  sizes['Packed tarball'] = { raw: packed, gzip: packed }
  return sizes
}

// ---------------------------------------------------------------------- speed
const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const upper = sorted[middle] ?? Number.NaN
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? upper) + upper) / 2
}

/** With fewer pages the test below cannot find a difference. With 10 it does so in spite of a slow page. */
const comparable = rounds >= 5

/** Whether two sets of timings differ by more than chance: the rank-sum test of Mann and Whitney, at the 1% level. */
const differ = (before: readonly number[], after: readonly number[]): boolean => {
  const pairs = before.length * after.length
  const slower = after.flatMap((a) => before.map((b) => (a === b ? 0.5 : Number(a > b))))
  const surplus = slower.reduce((sum, value) => sum + value, 0) - pairs / 2
  return Math.abs(surplus) > 2.58 * Math.sqrt((pairs * (before.length + after.length + 1)) / 12)
}

/** Medians of the pages a revision was measured on, per scenario. */
type Timings = Map<string, number[]>

/** Fixtures left on a page to see what they hold in memory. */
const MEMORY = {
  '20 SoraSelect, 50 options each': `'select', 20, 50`,
  '20 SoraDateInput': `'date', 20, 0`,
}

const openPage = async (browser: Browser, dist: string): Promise<Page> => {
  const context = await browser.newContext()
  await context.route('http://localhost/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    await route.fulfill({
      path: `${dist}${pathname === '/' ? '/index.html' : pathname}`,
      // An isolated page has timers of 5 instead of 100 microseconds.
      headers: {
        'cross-origin-opener-policy': 'same-origin',
        'cross-origin-embedder-policy': 'require-corp',
      },
    })
  })
  const page = await context.newPage()
  page.on('pageerror', (error) => {
    throw error
  })
  await page.goto('http://localhost/')
  return page
}

/** Live heap and DOM nodes a fixture adds to a page. */
const measureMemory = async (page: Page, fixture: string): Promise<{ heap: number; nodes: number }> => {
  const session = await page.context().newCDPSession(page)
  await session.send('Performance.enable')
  const read = async (): Promise<{ heap: number; nodes: number }> => {
    await session.send('HeapProfiler.collectGarbage')
    const { metrics } = await session.send('Performance.getMetrics')
    const metric = (name: string): number => metrics.find((entry) => entry.name === name)?.value ?? 0
    return { heap: metric('JSHeapUsedSize'), nodes: metric('Nodes') }
  }
  const before = await read()
  await page.evaluate(`benchmark.hold(${fixture})`)
  const after = await read()
  return { heap: after.heap - before.heap, nodes: after.nodes - before.nodes }
}

const measureSpeed = async (revisions: readonly Revision[]) => {
  for (const { app } of revisions) await build({ root: app, configFile: viteConfig, logLevel: 'error' })

  const executablePath = process.env['SORA_CHROMIUM_PATH']
  const browser = await chromium.launch(executablePath ? { executablePath } : {})
  const timings = revisions.map((): Timings => new Map())
  const memory = revisions.map((): Record<string, { heap: number; nodes: number }> => ({}))
  try {
    for (let round = 0; round < rounds; round++) {
      for (let turn = 0; turn < revisions.length; turn++) {
        // Every revision gets every position in the order.
        const index = (turn + round) % revisions.length
        const page = await openPage(browser, `${revisions[index]?.app}/dist`)
        for (const name of (await page.evaluate('benchmark.scenarios')) as string[]) {
          const samples = (await page.evaluate(`benchmark.run(${JSON.stringify(name)}, 2, 5)`)) as
            | number[]
            | null
          if (samples) timings[index]?.set(name, [...(timings[index].get(name) ?? []), median(samples)])
        }
        await page.context().close()
      }
      console.error(`round ${round + 1} of ${rounds}`)
    }
    for (const [index, { app }] of revisions.entries()) {
      for (const [name, fixture] of Object.entries(MEMORY)) {
        const page = await openPage(browser, `${app}/dist`)
        const held = await measureMemory(page, fixture)
        Object.assign(memory[index] ?? {}, { [name]: held })
        await page.context().close()
      }
    }
    return { browser: browser.version(), timings, memory }
  } finally {
    await browser.close()
  }
}

// --------------------------------------------------------------------- report
const change = (value: number, previous: number | undefined): string => {
  if (previous === undefined || previous === 0) return ''
  const percent = Math.round((value / previous - 1) * 100)
  return percent === 0 ? ' (±0%)' : ` (${percent > 0 ? '+' : '−'}${Math.abs(percent)}%)`
}

/** One row per name, one column per revision; `cell` gets the name and the position of the revision. */
const table = (
  title: string,
  revisions: readonly Revision[],
  names: readonly string[],
  cell: (name: string, index: number) => string,
): void => {
  const row = (first: string, cells: readonly string[]): string => `| ${first} | ${cells.join(' | ')} |`
  const lines = names.map((name) =>
    row(
      name,
      [...revisions.keys()].map((index) => cell(name, index)),
    ),
  )
  console.log(
    `\n${row(
      title,
      revisions.map(({ label }) => label),
    )}`,
  )
  console.log(
    row(
      '---',
      revisions.map(() => '---:'),
    ),
  )
  console.log(lines.join('\n'))
}

const started = performance.now()
const requested = positionals.length > 0 ? positionals : [git('merge-base', 'origin/main', 'HEAD'), '.']
const revisions: Revision[] = []
for (const argument of requested) revisions.push(await prepare(argument))

console.log(
  'Percentages compare each column with the one before it; ≈ means no difference beyond chance.' +
    (comparable ? '' : ' Times are not compared: that takes at least 5 rounds.'),
)
console.log(
  `\n${revisions.map((revision) => `${revision.label}: Vue ${revision.vue}`).join(', ')}. Node ${process.version}, ${cpus()[0]?.model.trim()}.`,
)
const report: Record<string, unknown> = { revisions }

if (flags.only !== 'speed') {
  const sizes: Record<string, Size>[] = []
  for (const revision of revisions) sizes.push(await measureSize(revision))
  report['size'] = sizes
  for (const kind of ['gzip', 'raw'] as const) {
    table(
      kind === 'gzip' ? 'Size, minified and gzipped' : 'Size, minified',
      revisions,
      Object.keys(sizes[0] ?? {}),
      (name, index) => {
        const value = sizes[index]?.[name]?.[kind] ?? 0
        return `${kib(value)}${change(value, sizes[index - 1]?.[name]?.[kind])}`
      },
    )
  }
}

if (flags.only !== 'size') {
  const { browser, timings, memory } = await measureSpeed(revisions)
  report['speed'] = timings.map((timing) => Object.fromEntries(timing))
  report['memory'] = memory
  table(
    `Time in ms, Chromium ${browser}`,
    revisions,
    [...new Set(timings.flatMap((timing) => [...timing.keys()]))],
    (name, index) => {
      const pages = timings[index]?.get(name)
      if (!pages) return 'n/a'
      const value = median(pages)
      const shown = value.toFixed(value < 10 ? 2 : 1)
      const previous = timings[index - 1]?.get(name)
      if (!previous || !comparable) return shown
      return `${shown}${differ(previous, pages) ? change(value, median(previous)) : ' (≈)'}`
    },
  )
  for (const kind of ['heap', 'nodes'] as const) {
    table(
      kind === 'heap' ? 'JavaScript heap' : 'DOM nodes',
      revisions,
      Object.keys(MEMORY),
      (name, index) => {
        const value = memory[index]?.[name]?.[kind] ?? 0
        return `${kind === 'heap' ? kib(value) : value}${change(value, memory[index - 1]?.[name]?.[kind])}`
      },
    )
  }
}

await writeFile(`${directory}/report.json`, `${JSON.stringify(report, null, 2)}\n`)
console.error(`benchmark finished in ${((performance.now() - started) / 1000).toFixed(0)}s`)
