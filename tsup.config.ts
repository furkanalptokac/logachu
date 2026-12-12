import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: 'cjs',
    outDir: './dist/cjs',
    external: ['typescript'],
    target: 'node18',
    splitting: false,
    sourcemap: true,
    clean: true,
  },
  {
    entry: ['src/index.ts'],
    format: 'esm',
    outDir: './dist/esm',
    external: ['typescript'],
    target: 'node18',
    splitting: false,
    sourcemap: true,
    clean: true,
  },
]);
