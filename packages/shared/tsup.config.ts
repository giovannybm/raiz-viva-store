import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  // Keep existing declarations available to consumers while watch mode rebuilds.
  clean: !process.argv.includes('--watch'),
  sourcemap: true,
  splitting: false,
  treeshake: true,
  target: 'es2022',
});
