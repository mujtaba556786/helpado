import { defineConfig } from 'vitest/config';

// Admin UI tests (Vitest + Testing Library). The node:test API suites in
// test/*.test.js run separately via `npm run test:api`.
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['test/ui/**/*.test.{ts,tsx}'],
    setupFiles: ['test/ui/setup.ts'],
  },
});
