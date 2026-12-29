import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { describe, expect, it } from 'vitest'
import * as icons from '../../packages/ui/src/internal/icons.ts'

const file = fileURLToPath(new URL('../../packages/ui/src/internal/icons.ts', import.meta.url))

/** What a bundler keeps of the icons for an application that imports only `name`. */
const bundle = async (name: string): Promise<string> => {
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'entry',
        resolveId: (id) => (id === 'virtual:entry' ? id : null),
        load: (id) => (id === 'virtual:entry' ? `export { ${name} } from ${JSON.stringify(file)}` : null),
      },
    ],
    build: {
      write: false,
      rolldownOptions: { input: 'virtual:entry', preserveEntrySignatures: 'strict' },
    },
  })
  return JSON.stringify(output)
}

describe('icons', () => {
  it('leaves the icons an application does not import out of its bundle', async () => {
    const code = await bundle('iconCheck')
    const kept = Object.entries(icons)
      .filter(([, icon]) => code.includes(icon.paths.at(-1) ?? ''))
      .map(([name]) => name)
    expect(kept).toEqual(['iconCheck'])
  })
})
