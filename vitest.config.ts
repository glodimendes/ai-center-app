import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve(import.meta.dirname, 'shared') } },
  // A fixed zone, so tests mean the same on any computer.
  test: { include: ['tests/**/*.test.ts'], env: { TZ: 'Europe/Zurich' } }
})
