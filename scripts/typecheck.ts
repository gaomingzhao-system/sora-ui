/**
 * Type-checks every project with vue-tsc (the TypeScript 7 engine behind the
 * classic compiler API; see docs/compatibility.md).
 *
 *   node scripts/typecheck.ts            all projects
 *   node scripts/typecheck.ts ui gallery only the named ones
 */
import { typecheck } from './shared.ts'

const projects: Readonly<Record<string, string>> = {
  theme: 'packages/theme/tsconfig.json',
  ui: 'packages/ui/tsconfig.json',
  gallery: 'apps/gallery/tsconfig.json',
  tests: 'tests/tsconfig.json',
  unit: 'tests/unit/tsconfig.json',
  e2e: 'tests/e2e/tsconfig.json',
  tooling: 'tsconfig.json',
}

const requested = process.argv.slice(2)
const names = requested.length > 0 ? requested : Object.keys(projects)
let failed = false

for (const name of names) {
  const tsconfig = projects[name]
  if (!tsconfig) {
    console.error(`unknown project "${name}". Known: ${Object.keys(projects).join(', ')}`)
    process.exit(2)
  }
  if (!typecheck(name, tsconfig)) failed = true
}

process.exit(failed ? 1 : 0)
