import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import logachu from '../dist/index.mjs';

const unzip = promisify(gunzip);
const dir = await mkdtemp(join(tmpdir(), 'logachu-stress-'));
const count = 100000;
const batch = 10000;
const lines = 1000;
const delay = monitorEventLoopDelay({ resolution: 1 });

async function measure(mode) {
  const file = { type: 'file', path: join(dir, mode + '.log') };
  if (mode !== 'plain') file.rotation = { maxLines: lines };
  if (mode === 'gzip') file.retention = { compress: true };
  const logger = logachu({ level: 'info', transports: [file] });
  delay.reset();
  delay.enable();
  const start = performance.now();
  for (let i = 1; i <= count; i++) {
    logger.info(String(i));
    if (i % batch === 0) await logger.flush();
  }
  const elapsed = performance.now() - start;
  delay.disable();
  const expected = mode === 'plain' ? 1 : count / lines;
  assert.equal(
    (await readdir(dir)).filter((name) => name.startsWith(mode)).length,
    expected
  );
  let index = 0;
  for (let i = 1; i <= expected; i++) {
    const zipped = mode === 'gzip' && i < expected;
    const name =
      mode === 'plain' ? 'plain.log' : `${mode}-${i}.log${zipped ? '.gz' : ''}`;
    const buffer = await readFile(join(dir, name));
    const text = (zipped ? await unzip(buffer) : buffer).toString();
    const records = text.trimEnd().split('\n');
    assert.equal(records.length, count / expected);
    for (const record of records)
      assert.ok(record.endsWith(' INFO: ' + ++index));
  }
  assert.equal(index, count);
  console.log({
    mode,
    records: index,
    files: expected,
    elapsedMs: Math.round(elapsed),
    recordsPerSecond: Math.round((count * 1000) / elapsed),
    maxEventLoopDelayMs: Number((delay.max / 1e6).toFixed(2)),
  });
}

try {
  for (const mode of ['plain', 'rotated', 'gzip']) await measure(mode);
} finally {
  await rm(dir, { recursive: true, force: true });
}
