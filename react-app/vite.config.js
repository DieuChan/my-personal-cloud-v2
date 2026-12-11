import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const appRoot = fileURLToPath(new URL('.', import.meta.url))
const page = (name) => resolve(appRoot, `${name}.html`)

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
          ],
        },
      },
      input: {
        index: page('index'),
        gallery: page('gallery'),
        albums: page('albums'),
        photo: page('photo'),
        login: page('login'),
        admin: page('admin'),
      },
    },
  },
})
