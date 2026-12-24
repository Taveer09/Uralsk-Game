import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Вся игра собирается в один HTML-файл: его можно открыть двойным щелчком.
export default defineConfig({ base: './', assetsInclude: ['**/*.bin'], plugins: [viteSingleFile()], build: { target: 'es2022', chunkSizeWarningLimit: 9000, assetsInlineLimit: 1e8 } })
