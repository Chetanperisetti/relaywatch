import { build } from 'esbuild'
import { mkdir, copyFile } from 'node:fs/promises'
await mkdir('dist', { recursive: true })
await build({
  entryPoints: ['web/app.tsx'],
  bundle: true,
  minify: true,
  outfile: 'dist/app.js',
  target: 'es2022',
})
await copyFile('web/index.html', 'dist/index.html')
