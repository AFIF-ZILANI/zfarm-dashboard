import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // react-hook-form changes formState.errors in place, so the compiler's cached JSX never shows an error
    // set after the server answers (setError in onError): the form looks like it did nothing. Files that use
    // it are left uncompiled. Revisit when react-hook-form hands out a new errors object on setError.
    babel({
      presets: [
        reactCompilerPreset({
          // Only our own source files: Vite's virtual modules ("\0vite/...") aren't files to read.
          sources: (file: string) =>
            file.includes('/src/') && !file.includes('\0') && !fs.readFileSync(file, 'utf8').includes('react-hook-form'),
        }),
      ],
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
})
