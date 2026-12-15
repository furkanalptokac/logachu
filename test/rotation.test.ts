import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
  utimes,
  symlink,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import logachu, { type FileTransportConfig } from '../src';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'logachu-rotate-'));
  jest.spyOn(process, 'cwd').mockReturnValue(dir);
});
afterEach(async () => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

function create(options: Partial<FileTransportConfig> = {}) {
  return logachu({
    name: 'app-name',
    transports: [
      {
        type: 'file',
        path: dir,
        filename: '{name}-logs-{index}.log',
        rotation: { maxLines: 1000 },
        ...options,
      },
    ],
  });
}
const read = (name: string) => readFile(join(dir, name), 'utf8');

test('splits a batch at 1000 lines and resumes on the next launch', async () => {
  const first = create();
  for (let i = 1; i <= 1001; i++) first.info(String(i));
  await first.flush();
  const second = create();
  for (let i = 1002; i <= 2500; i++) second.info(String(i));
  await second.flush();
  const parts = await Promise.all(
    [1, 2, 3].map((i) => read(`app-name-logs-${i}.log`))
  );
  expect(parts.map((part) => part.trim().split('\n').length)).toEqual([
    1000, 1000, 500,
  ]);
  expect(
    parts
      .join('')
      .trim()
      .split('\n')
      .every((line, i) => line.endsWith('INFO: ' + (i + 1)))
  ).toBe(true);
});

test('path-only rotation, UTF-8 bytes, exact boundary, oversized record and embedded newline', async () => {
  const size = Buffer.byteLength('[2026-01-01T00:00:00.000Z] INFO: 🌊\n');
  const logger = logachu({
    transports: [
      {
        type: 'file',
        path: join(dir, 'utf.log'),
        rotation: { maxSize: 2 * size },
      },
    ],
  });
  for (const msg of ['🌊', '🌊', '🌊', 'a'.repeat(200), 'a\nb'])
    logger.info(msg);
  await logger.flush();
  expect(Buffer.byteLength(await read('utf-1.log'))).toBe(2 * size);
  expect(Buffer.byteLength(await read('utf-2.log'))).toBe(size);
  expect(await read('utf-3.log')).toContain('a'.repeat(200));
  expect(await read('utf-4.log')).toMatch(/INFO: a\\nb\n$/);
});

test.each([
  ['hourly', 'text'],
  ['daily', 'text'],
  ['hourly', 'json'],
  ['daily', 'json'],
] as const)(
  'uses UTC record timestamps for %s rotation in %s',
  async (interval, format) => {
    jest.useFakeTimers({
      doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
    });
    jest.setSystemTime(new Date('2026-01-01T22:59:59Z'));
    const logger = create({
      format,
      filename: '{name}-{date}-{index}.log',
      rotation: { interval, maxLines: 5 },
    });
    logger.info('first');
    jest.setSystemTime(new Date('2026-01-01T23:00:00Z'));
    logger.info('second');
    jest.setSystemTime(new Date('2026-01-02T00:00:00Z'));
    logger.info('third', { 0: 'numeric' });
    await logger.flush();
    expect((await readdir(dir)).length).toBe(interval === 'daily' ? 2 : 3);
    expect(
      await read(
        interval === 'daily'
          ? 'app-name-2026-01-02-1.log'
          : 'app-name-2026-01-02-1-00.log'
      )
    ).toContain('third');
  }
);

test('retains the newest files including active, compresses closed files and scopes cleanup', async () => {
  await writeFile(join(dir, 'other-1.log'), 'untouched');
  await symlink(join(dir, 'other-1.log'), join(dir, 'app-name-logs-90.log'));
  const logger = create({
    rotation: { maxLines: 1 },
    retention: { maxFiles: 3, compress: true },
  });
  for (let i = 1; i <= 12; i++) logger.info(String(i));
  await logger.flush();
  expect((await readdir(dir)).sort()).toEqual([
    'app-name-logs-10.log.gz',
    'app-name-logs-11.log.gz',
    'app-name-logs-12.log',
    'app-name-logs-90.log',
    'other-1.log',
  ]);
  expect(
    gunzipSync(await readFile(join(dir, 'app-name-logs-11.log.gz'))).toString()
  ).toMatch(/INFO: 11\n$/);
  expect(await read('app-name-logs-90.log')).toBe('untouched');
});

test('expires only old closed files on restart and resumes numeric indices', async () => {
  for (const index of [1, 2, 10])
    await writeFile(join(dir, `app-name-logs-${index}.log`), 'old\n');
  await utimes(join(dir, 'app-name-logs-1.log'), 0, 0);
  const logger = create({ retention: { maxAge: '7d' } });
  logger.info('new');
  await logger.flush();
  expect((await readdir(dir)).sort()).toEqual([
    'app-name-logs-10.log',
    'app-name-logs-2.log',
  ]);
  expect(await read('app-name-logs-10.log')).toContain('INFO: new');
});

test('routes per destination independently of the default level and keeps ANSI out of files', async () => {
  const output = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const logger = logachu({
    level: 'warn',
    transports: [
      { type: 'console', level: 'debug', colorize: true },
      { type: 'file', level: 'error', path: join(dir, 'errors.log') },
      { type: 'file', path: dir, filename: 'worker-{pid}.log' },
    ],
  });
  logger.debug('debug');
  logger.info('hidden');
  logger.level = 'info';
  logger.info('visible');
  logger.error('error');
  await logger.flush();
  expect(output.mock.calls[0][0]).toContain('\x1b[36m');
  expect(await read('errors.log')).toMatch(/^\[.+\] ERROR: error\n$/);
  expect(
    (await read(`worker-${process.pid}.log`))
      .trim()
      .split('\n')
      .map((s) => s.split(': ').pop())
  ).toEqual(['visible', 'error']);
});

test.each([
  { rotation: { maxLines: 0 } },
  { rotation: { maxSize: '100' } },
  { rotation: { interval: 'weekly' } },
  { retention: { maxFiles: -1 } },
  { retention: { maxAge: '0d' } },
  { filename: '../unsafe.log' },
  { filename: '{unknown}.log' },
  { filename: '{index}-{index}.log' },
  { level: 'invalid' },
])('rejects invalid settings %j', (value) => {
  expect(() => create(value as Partial<FileTransportConfig>)).toThrow();
});

test('does not overwrite a conflicting archive or lose subsequent records', async () => {
  const warning = jest
    .spyOn(process, 'emitWarning')
    .mockImplementation(() => undefined);
  const logger = create({
    rotation: { maxLines: 1 },
    retention: { compress: true },
  });
  logger.info('first');
  await logger.flush();
  await writeFile(join(dir, 'app-name-logs-1.log.gz'), 'existing');
  logger.info('second');
  logger.info('third', { 0: 'numeric' });
  await expect(logger.flush()).rejects.toMatchObject({ code: 'EEXIST' });
  expect(warning).toHaveBeenCalled();
  expect(await read('app-name-logs-1.log.gz')).toBe('existing');
  expect(await read('app-name-logs-1.log')).toContain('first');
  expect(
    gunzipSync(await readFile(join(dir, 'app-name-logs-2.log.gz'))).toString()
  ).toContain('second');
  expect(await read('app-name-logs-3.log')).toContain('third');
  expect((await readdir(dir)).some((name) => name.endsWith('.tmp'))).toBe(
    false
  );
});

test('resumes a size-only file and repairs a missing final newline', async () => {
  await writeFile(join(dir, 'app-name-logs-1.log'), 'previous');
  const logger = create({ rotation: { maxSize: '1KB' } });
  logger.info('next');
  await logger.flush();
  expect(await read('app-name-logs-1.log')).toMatch(
    /^previous\n\[.+\] INFO: next\n$/
  );
});

test('uses the earliest size or line threshold and keeps only the active file when maxFiles is one', async () => {
  const logger = create({
    rotation: { maxLines: 2, maxSize: '1KB' },
    retention: { maxFiles: 1 },
  });
  logger.info('x'.repeat(990));
  logger.info('second');
  logger.info('third', { 0: 'numeric' });
  logger.info('fourth');
  await logger.flush();
  expect(await readdir(dir)).toEqual(['app-name-logs-3.log']);
  expect(await read('app-name-logs-3.log')).toMatch(/^\[.+\] INFO: fourth\n$/);
});
