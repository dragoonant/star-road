import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5291, strictPort: true },
  build: { outDir: 'dist', target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 },
});
