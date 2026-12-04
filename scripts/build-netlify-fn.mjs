import { build } from '../node_modules/esbuild/lib/main.js'
import { mkdirSync } from 'node:fs'

mkdirSync('netlify/functions', { recursive: true })

await build({
  entryPoints: ['server/netlify-entry.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  minify: true,
  outfile: 'netlify/functions/ai.mjs',
})

console.log('Built netlify/functions/ai.mjs')
