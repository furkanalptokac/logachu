import { defineConfig } from 'tsdown';

const release = process.env.NODE_ENV === 'production';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs'],
  target: 'node18',
  platform: 'node',
  deps: { neverBundle: ['typescript'] },
  sourcemap: !release,
  minify: release && { mangle: { keepNames: true } },
  dts: true,
  clean: true,
});
