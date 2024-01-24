import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: 'cjs',
    outDir: './dist/cjs',
    splitting: false,
    sourcemap: true,
    clean: true,
  },
  {
    entry: ['src/index.ts'],
    format: 'esm',
    outDir: './dist/esm',
    splitting: false,
    sourcemap: true,
    clean: true,
  },
]);
