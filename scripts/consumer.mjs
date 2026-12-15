// Run in a temporary project containing only the installed Logachu tarball.
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import logachu, { logger } from 'logachu';

console.log('Testing Logachu on', process.version);
assert.equal(process.versions.node.split('.')[0], process.argv[2]);
const cjs = createRequire(import.meta.url)('logachu');
assert.equal(logger, cjs.logger);
assert.equal(logachu, cjs.logachu);

const dir = await mkdtemp(join(tmpdir(), 'logachu-runtime-'));
try {
  process.env.LOGACHU_FORMAT = 'json';
  const log = cjs.logachu({
    defaults: { service: 'orders' },
    redact: true,
    transports: [
      {
        type: 'file',
        path: join(dir, 'app.log'),
        rotation: { maxLines: 1 },
      },
    ],
  });
  const request = log.child({ id: 42 });
  assert.equal(request.isLevelEnabled('debug'), false);
  request.info('start', () => ({ token: 'secret', rows: 3n }));
  request.error(new Error('failed'));
  await log.shutdown();
  const record = async (n) =>
    JSON.parse(await readFile(join(dir, `app-${n}.log`), 'utf8'));
  const first = await record(1);
  assert.equal(first.token, '[REDACTED]');
  assert.equal(first.rows, '3');
  assert.equal(first.service, 'orders');
  assert.equal(first.id, 42);
  assert.equal((await record(2)).error.message, 'failed');
} finally {
  await rm(dir, { recursive: true, force: true });
}
