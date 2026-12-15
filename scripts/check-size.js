import { execFileSync } from 'node:child_process';

const [pkg] = JSON.parse(
  execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: new URL('../dist/', import.meta.url),
    encoding: 'utf8',
  })
);

function check(label, bytes, limit) {
  console.log(`${label}: ${bytes} / ${limit} bytes`);
  if (bytes > limit) process.exitCode = 1;
}

check('Archive', pkg.size, 14500);
check('Unpacked', pkg.unpackedSize, 36000);
function entrySize(path) {
  const file = pkg.files.find((entry) => entry.path === path);
  if (!file) throw new Error(`Missing package entry: ${path}`);
  return file.size;
}

const runtime = entrySize('index.cjs');
check('CommonJS', runtime, 12000);
check('ESM including shared runtime', runtime + entrySize('index.mjs'), 12200);

const rotation = pkg.files.find((file) => /^rotation-.*\.cjs$/.test(file.path));
if (!rotation) throw new Error('Missing rotation module');
check('Optional rotation module', rotation.size, 3800);
