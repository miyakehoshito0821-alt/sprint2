/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // ENV-01 (06 §2): the browser calls /api on the dev server, which forwards it to the backend.
  // https://vite.dev/config/server-options
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
    },
  },
  // Unit tests sit next to the code in src/, screen integration tests in tests/integration
  // (07 §0.1). https://vitest.dev/config/
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
  },
})
