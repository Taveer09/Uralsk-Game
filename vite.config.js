import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { statSync } from 'node:fs'

const size = p => statSync(new URL(p, import.meta.url)).size
// Обычная сборка — для сайта. `npm run build:single` кладёт всю игру в один HTML-файл.
export default defineConfig(({ mode }) => {
  const single = mode === 'single'
  return {
    base: './', assetsInclude: ['**/*.pack'], plugins: single ? [viteSingleFile()] : [],
    define: { __SIZES__: JSON.stringify({ map: size('src/data/map.json'), people: size('src/data/people.pack'), code: 900000 }) },
    build: { target: 'es2022', chunkSizeWarningLimit: 9000, assetsInlineLimit: single ? 1e8 : 2000, outDir: single ? 'dist-single' : 'dist', rollupOptions: single ? {} : { output: { manualChunks: { three: ['three'] } } } }
  }
})
