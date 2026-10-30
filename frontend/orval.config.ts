// Generates the API client from the backend's OpenAPI document (01 §6, 05 §0.1).
// Run `npm run api:generate` after backend/openapi.json changes; CI checks the output is current.
// https://orval.dev/docs/guides/react-query.md, https://orval.dev/docs/guides/fetch.md
import { defineConfig } from 'orval';

export default defineConfig({
  api: {
    input: { target: '../backend/openapi.json' },
    output: {
      mode: 'single',
      target: './src/api/generated/endpoints.ts',
      schemas: './src/api/generated/model',
      client: 'react-query',
      httpClient: 'fetch',
      clean: true,
      override: {
        mutator: { path: './src/api/fetcher.ts', name: 'customFetch' },
        fetch: { includeHttpResponseReturnType: false },
      },
    },
  },
});
