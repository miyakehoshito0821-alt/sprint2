/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // ENV-01 (06 §2): the browser calls /api on the dev server, which forwards it to the backend.
  // `vite preview` forwards the same way (preview.proxy defaults to server.proxy). The e2e tests
  // point it at their own backend with API_PROXY_TARGET (07 §0.2).
  // https://vite.dev/config/server-options https://vite.dev/config/preview-options
  server: {
    proxy: {
      '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:8000',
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
