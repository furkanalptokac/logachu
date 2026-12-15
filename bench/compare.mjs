import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const count = 25000;
const engines = ['logachu', 'pino', 'winston'];
async function writer(name, file) {
  if (name === 'logachu') {
    const { default: logachu } = await import('../dist/index.mjs');
    const log = logachu({
      format: 'json',
      transports: [{ type: 'file', path: file }],
    });
    return {
      write: (data) => log.info('imported', data),
      close: () => log.shutdown(),
    };
  }
  if (name === 'pino') {
    const { default: pino } = await import('pino');
    const dest = pino.destination({ dest: file, sync: false });
    await once(dest, 'ready');
    const log = pino(
      { base: null, timestamp: pino.stdTimeFunctions.isoTime },
      dest
    );
    return {
      write: (data) => log.info(data, 'imported'),
      close: async () => {
        const closed = once(dest, 'close');
        dest.end();
        await closed;
      },
    };
  }
  const { default: winston } = await import('winston');
  const dest = new winston.transports.File({ filename: file });
  const log = winston.createLogger({
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.json()
    ),
    transports: [dest],
  });
  await once(dest, 'open');
  return {
    write: (data) => log.info('imported', data),
    close: async () => {
      const done = once(log, 'finish');
      log.end();
      await done;
    },
  };
}

async function run(name) {
  const dir = await mkdtemp(join(tmpdir(), 'logachu-bench-'));
  try {
    const file = join(dir, 'records.log');
    const log = await writer(name, file);
    const lag = monitorEventLoopDelay({ resolution: 1 });
    lag.enable();
    await delay(10);
    const start = performance.now();
    for (let id = 0; id < count; id++) log.write({ id, service: 'worker' });
    await log.close();
    const ms = performance.now() - start;
    const maxRSS = process.resourceUsage().maxRSS;
    await delay(5);
    lag.disable();
    const data = await readFile(file, 'utf8');
    const lines = data.trimEnd().split('\n');
    assert.equal(lines.length, count);
    for (const [id, line] of lines.entries()) {
      const record = JSON.parse(line);
      assert.equal(record.id, id);
      assert.equal(record.service, 'worker');
      assert.equal(record.message ?? record.msg, 'imported');
    }
    console.log(
      JSON.stringify({
        recordsPerSecond: Math.round((count * 1000) / ms),
        peakMiB: Math.round(maxRSS / 1024),
        maxDelayMs: Math.round(lag.max / 1e6),
        bytes: Buffer.byteLength(data),
      })
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (process.argv[2]) {
  await run(process.argv[2]);
} else {
  const results = Object.fromEntries(engines.map((name) => [name, []]));
  for (let round = 0; round < 3; round++) {
    for (let offset = 0; offset < engines.length; offset++) {
      const name = engines[(round + offset) % engines.length];
      const data = execFileSync(
        process.execPath,
        [fileURLToPath(import.meta.url), name],
        { encoding: 'utf8', timeout: 30000 }
      );
      results[name].push(JSON.parse(data));
    }
  }
  console.log(
    process.version,
    process.platform,
    process.arch,
    count,
    'JSON records per run, median of three'
  );
  console.table(
    engines.map((name) => {
      const rows = results[name];
      const median = (key) =>
        rows.map((row) => row[key]).sort((a, b) => a - b)[1];
      return {
        name,
        ...Object.fromEntries(
          Object.keys(rows[0]).map((key) => [key, median(key)])
        ),
      };
    })
  );
}
