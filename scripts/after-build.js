import { copyFile, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../package.json', import.meta.url);
const pkg = JSON.parse(await readFile(root, 'utf8'));
delete pkg.scripts;
delete pkg.devDependencies;
delete pkg.config;
delete pkg.private;
pkg.files = ['*.cjs', '*.mjs', '*.d.cts', '*.d.mts', 'README.md', 'LICENSE'];

for (const file of ['README.md', 'LICENSE']) {
  await copyFile(new URL(file, root), new URL('dist/' + file, root));
}

// The published package lives inside dist, so its entry points are relative to it.
const manifest = JSON.stringify(pkg, (_, value) =>
  typeof value === 'string' ? value.replace(/^\.\/dist\//, './') : value
);
await writeFile(new URL('../dist/package.json', import.meta.url), manifest);

// Keep a single module cache and file queue when ESM and CJS coexist.
await writeFile(
  new URL('../dist/index.mjs', import.meta.url),
  `import api from './index.cjs';
export const { logachu, logger, defineConfig, loadConfig } = api;
export default logachu;
`
);
await writeFile(
  new URL('../dist/index.d.mts', import.meta.url),
  "export * from './index.cjs';\nexport { logachu as default } from './index.cjs';\n"
);
