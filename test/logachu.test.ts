import Logachu, { loadConfig, logachu } from '../src';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'logachu-'));
  jest.spyOn(process, 'cwd').mockReturnValue(cwd);
});

afterEach(async () => {
  jest.restoreAllMocks();
  await rm(cwd, { recursive: true, force: true });
});

test('defaults to info and isolates transport settings between calls', async () => {
  expect(logachu).toBe(Logachu);
  const first = await loadConfig();
  first.transports.length = 0;
  expect(await Logachu.loadConfig()).toEqual({
    level: 'info',
    transports: [{ type: 'console' }],
  });
});

test('filters lower levels and includes metadata', async () => {
  const output = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const logger = await Logachu.fromConfig();
  logger.debug('hidden');
  logger.info('started', { port: 3000 });
  expect(output).toHaveBeenCalledTimes(1);
  expect(output).toHaveBeenCalledWith(
    expect.stringContaining('INFO: started {"port":3000}')
  );
  logger.level = 'debug';
  logger.debug('visible');
  expect(output).toHaveBeenCalledTimes(2);
});

test('creates independent loggers synchronously from inline options', () => {
  const output = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const logger = logachu({ level: 'debug' });
  logger.debug('visible');
  logachu().debug('hidden');
  expect(output).toHaveBeenCalledTimes(1);
  expect(output).toHaveBeenCalledWith(
    expect.stringContaining('DEBUG: visible')
  );
});

test('rejects invalid inline options before returning a logger', () => {
  expect(() => logachu({ transports: [] })).toThrow('At least one transport');
});

test('caches JSON defaults, applies partial overrides and isolates instances', async () => {
  const file = join(cwd, 'logachu.config.json');
  await writeFile(
    file,
    JSON.stringify({ level: 'error', transports: [{ type: 'file' }] })
  );
  const first = logachu();
  expect(first.level).toBe('error');
  first.level = 'info';
  await rm(file);
  expect(logachu().level).toBe('error');
  const logger = logachu({ level: 'debug' });
  logger.debug('overridden');
  await logger.flush();
  expect(await readFile(join(cwd, 'logs/logachu.log'), 'utf8')).toContain(
    'DEBUG: overridden'
  );
});

test('loads JSON relative to the specified directory', async () => {
  const dir = await mkdtemp(join(cwd, 'app-'));
  await writeFile(
    join(dir, 'logachu.config.json'),
    JSON.stringify({ transports: [{ type: 'file', path: './service.log' }] })
  );
  const logger = await logachu.fromConfig({ cwd: dir });
  logger.info('service');
  await logger.flush();
  expect(await readFile(join(dir, 'service.log'), 'utf8')).toContain(
    'INFO: service'
  );
});

test.each([
  ['{', 'Invalid JSON'],
  ['{"onError":true}', 'Invalid onError'],
  ['{"defaults":[]}', 'Invalid defaults'],
  ['{"defaults":null}', 'Invalid defaults'],
  ['{"redact":"true"}', 'Invalid redact'],
  ['{"redact":["token",null]}', 'Invalid redact'],
  ['{"format":"yaml"}', 'Invalid format'],
  ['{"transports":[{"type":"console","format":null}]}', 'Invalid format'],
  ['{"level":"verbose"}', 'Invalid level'],
  ['{"transports":[{"type":"file","path":false}]}', 'Invalid file path'],
  ['{"transports":[{"type":"network"}]}', 'Unknown transport'],
])('rejects invalid config %s', async (source, message) => {
  await writeFile(join(cwd, 'logachu.config.json'), source);
  expect(() => logachu()).toThrow(message);
  await expect(loadConfig()).rejects.toThrow(message);
});

test('keeps file writes ordered across overlapping bursts', async () => {
  const path = join(cwd, 'burst.log');
  const logger = logachu({ transports: [{ type: 'file', path }] });
  for (let i = 0; i < 5000; i++) {
    logger.info(String(i));
    if (i % 100 === 0) await Promise.resolve();
  }
  await logger.flush();
  const lines = (await readFile(path, 'utf8')).trim().split('\n');
  expect(lines.map((line) => Number(line.split('INFO: ')[1]))).toEqual(
    Array.from({ length: 5000 }, (_, i) => i)
  );
});

test('flush reports a failed destination after other files finish', async () => {
  const warn = jest
    .spyOn(process, 'emitWarning')
    .mockImplementation(() => undefined);
  const good = join(cwd, 'good.log');
  const logger = logachu({
    transports: [
      { type: 'file', path: cwd },
      { type: 'file', path: good },
    ],
  });
  logger.info('test');
  await expect(logger.flush()).rejects.toThrow();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(await readFile(good, 'utf8')).toContain('INFO: test');
});

test('reports queue overflow and recovers for the next batch', async () => {
  jest.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
  const path = join(cwd, 'bounded.log');
  const logger = logachu({ transports: [{ type: 'file', path }] });
  logger.info('x'.repeat(4 * 1024 * 1024));
  await expect(logger.flush()).rejects.toThrow('queue full');
  logger.info('recovered');
  await logger.flush();
  expect(await readFile(path, 'utf8')).toContain('INFO: recovered');
});

test('uses JSON defaults from disk and supports text overrides per transport', async () => {
  await writeFile(join(cwd, 'logachu.config.json'), '{"format":"json"}');
  const output = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const logger = logachu({
    transports: [
      { type: 'console', colorize: true },
      { type: 'file', format: 'text' },
    ],
  });
  logger.info('ok', { id: 7, level: 'fake', timestamp: 0, message: 'fake' });
  await logger.flush();
  expect(JSON.parse(output.mock.calls[0][0])).toEqual({
    id: 7,
    level: 'info',
    message: 'ok',
    timestamp: expect.stringMatching(/Z$/),
  });
  expect(await readFile(join(cwd, 'logs/logachu.log'), 'utf8')).toContain(
    'INFO: ok'
  );
  logachu({ format: 'text' }).info('inline');
  expect(output.mock.calls[1][0]).toContain('INFO: inline');
});

test('child loggers snapshot bindings, isolate levels and apply per-call overrides', () => {
  const out = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const parent = logachu({ format: 'json', redact: true });
  const source = { account: { id: 1, token: 'secret' }, service: 'worker' };
  const child = parent.child(source);
  const nested = child.child({ service: 'billing', region: 'east' });
  source.account.id = 2;
  nested.level = 'debug';
  parent.debug('hidden');
  child.debug('hidden');
  nested.debug('ok', { region: 'west' });
  child.info('again');
  parent.info('root');
  const records = out.mock.calls.map(([line]) => JSON.parse(line));
  expect(records).toHaveLength(3);
  expect(records[0]).toMatchObject({
    account: { id: 1, token: '[REDACTED]' },
    service: 'billing',
    region: 'west',
  });
  expect(records[1].service).toBe('worker');
  expect(records[1].region).toBeUndefined();
  expect(records[2].account).toBeUndefined();
});

test('siblings share ordered file writes, rotation and flush with their parent', async () => {
  const log = logachu({
    format: 'json',
    transports: [
      { type: 'file', path: 'tasks.log', rotation: { maxLines: 2 } },
    ],
  });
  const a = log.child({ app: 'a' }),
    b = log.child({ app: 'b' });
  a.info('first');
  log.info('second');
  b.info('third');
  await a.flush();
  const read = async (i: number) =>
    (await readFile(join(cwd, 'tasks-' + i + '.log'), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  expect(await read(1)).toMatchObject([
    { message: 'first', app: 'a' },
    { message: 'second' },
  ]);
  expect(await read(2)).toMatchObject([{ message: 'third', app: 'b' }]);
});

test('trace and fatal respect per-output thresholds and silent mutes every destination', async () => {
  const out = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const err = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const log = logachu({
    level: 'fatal',
    format: 'json',
    transports: [
      { type: 'console' },
      { type: 'file', path: 'trace.log', level: 'trace' },
      { type: 'console', level: 'silent' },
    ],
  });
  log.trace('details');
  log.error('handled');
  log.fatal(new Error('critical'));
  expect(out).not.toHaveBeenCalled();
  expect(err).toHaveBeenCalledTimes(1);
  expect(JSON.parse(err.mock.calls[0][0])).toMatchObject({
    level: 'fatal',
    error: { message: 'critical' },
  });
  log.level = 'silent';
  log.fatal('muted');
  await log.flush();
  const lines = (await readFile(join(cwd, 'trace.log'), 'utf8'))
    .trim()
    .split('\n');
  expect(lines.map((line) => JSON.parse(line).level)).toEqual([
    'trace',
    'error',
    'fatal',
  ]);
  log.level = 'trace';
  log.trace('back');
  expect(JSON.parse(out.mock.calls[0][0]).level).toBe('trace');
  expect(err).toHaveBeenCalledTimes(1);
});

test('rejects inherited object keys as log levels', () => {
  expect(() => logachu({ level: 'constructor' as never })).toThrow(
    'Invalid level'
  );
});

test('shutdown drains once across a family and leaves independent loggers active', async () => {
  const out = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const log = logachu({ transports: [{ type: 'file', path: 'closing.log' }] });
  const child = log.child({ requestId: 7 });
  child.info('pending');
  const closing = child.shutdown();
  expect(log.shutdown()).toBe(closing);
  expect(log.flush()).toBe(closing);
  log.info('late');
  await closing;
  child.info('late');
  log.child({}).info('late');
  await log.flush();
  expect(await readFile(join(cwd, 'closing.log'), 'utf8')).toMatch(
    /INFO: pending \{"requestId":7\}\n$/
  );
  logachu().info('active');
  expect(out).toHaveBeenCalledTimes(1);
});

test('shutdown and overlapping flush report file errors consistently', async () => {
  jest.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
  const log = logachu({
    transports: [
      { type: 'file', path: cwd },
      { type: 'file', path: 'ok.log' },
    ],
  });
  log.info('sent');
  const results = await Promise.allSettled([
    log.flush(),
    log.shutdown(),
    log.shutdown(),
  ]);
  expect(results.map((result) => result.status)).toEqual([
    'rejected',
    'rejected',
    'rejected',
  ]);
  expect(await readFile(join(cwd, 'ok.log'), 'utf8')).toContain('sent');
});

test('default fields are snapshotted, redacted and overridden by child and event fields', () => {
  const out = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const defaults = {
    service: 'api',
    region: 'east',
    details: { token: 'private', build: 1 },
  };
  const log = logachu({ format: 'json', redact: true, defaults });
  defaults.details.build = 2;
  const child = log.child({ region: 'west' });
  child.info('one');
  child.info('two', { region: 'south', service: 'job' });
  log.info('three');
  expect(out.mock.calls.map(([line]) => JSON.parse(line))).toMatchObject([
    {
      service: 'api',
      region: 'west',
      details: { token: '[REDACTED]', build: 1 },
    },
    { service: 'job', region: 'south' },
    { service: 'api', region: 'east' },
  ]);
});
test('loads default fields from config and replaces them with inline defaults', async () => {
  await writeFile(
    join(cwd, 'logachu.config.json'),
    '{"defaults":{"service":"file"}}'
  );
  const out = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  logachu().info('one');
  (await logachu.fromConfig()).info('two');
  logachu({ defaults: { region: 'west' } }).info('three');
  expect(out.mock.calls[0][0]).toContain('{"service":"file"}');
  expect(out.mock.calls[1][0]).toContain('{"service":"file"}');
  expect(out.mock.calls[2][0]).toContain('{"region":"west"}');
});

test('level queries follow explicit thresholds, child levels, silence and shared shutdown', async () => {
  const log = logachu({
    level: 'error',
    transports: [{ type: 'console', level: 'debug' }, { type: 'file' }],
  });
  expect(log.isLevelEnabled('debug')).toBe(true);
  expect(log.isLevelEnabled('trace')).toBe(false);
  expect(log.isLevelEnabled('silent')).toBe(false);
  const child = log.child({});
  child.level = 'trace';
  expect(child.isLevelEnabled('trace')).toBe(true);
  log.level = 'silent';
  expect(log.isLevelEnabled('fatal')).toBe(false);
  expect(child.isLevelEnabled('info')).toBe(true);
  const done = log.shutdown();
  expect(child.isLevelEnabled('error')).toBe(false);
  await done;
});
test('level queries require at least one accepting transport', () => {
  const log = logachu({
    level: 'trace',
    transports: [
      { type: 'console', level: 'silent' },
      { type: 'console', level: 'warn' },
    ],
  });
  expect(log.isLevelEnabled('info')).toBe(false);
  expect(log.isLevelEnabled('warn')).toBe(true);
});

test('lazy metadata executes once across formats and only after filtering', async () => {
  const out = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const build = jest.fn(() => ({ token: 'private', count: BigInt(10) }));
  const log = logachu({
    redact: true,
    transports: [
      { type: 'console' },
      { type: 'file', path: 'lazy.log', format: 'json' },
    ],
  });
  log.debug('skipped', build);
  expect(build).not.toHaveBeenCalled();
  log.child({ app: 'api' }).info('computed', build);
  await log.shutdown();
  log.info('ignored', build);
  expect(build).toHaveBeenCalledTimes(1);
  expect(out.mock.calls[0][0]).toContain('"token":"[REDACTED]"');
  expect(
    JSON.parse(await readFile(join(cwd, 'lazy.log'), 'utf8'))
  ).toMatchObject({ app: 'api', token: '[REDACTED]', count: '10' });
});
test('lazy errors preserve the log message and skip failed metadata', () => {
  const out = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const log = logachu({ format: 'json' });
  log.error(new Error('retry'), () => {
    throw Error('private');
  });
  expect(out.mock.calls[0][0]).not.toContain('private');
  expect(JSON.parse(out.mock.calls[0][0])).toMatchObject({
    message: 'retry',
    metadata: '[Unserializable]',
    error: { message: 'retry' },
  });
});

describe('environment settings', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', { ...process.env });
  });
  test('inline settings override env, which overrides the file, on both APIs', async () => {
    await writeFile(
      join(cwd, 'logachu.config.json'),
      '{"enabled":false,"level":"warn","format":"text"}'
    );
    const out = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const disabled = logachu();
    Object.assign(process.env, {
      LOGACHU_ENABLED: 'true',
      LOGACHU_LEVEL: 'debug',
      LOGACHU_FORMAT: 'json',
    });
    disabled.info('no');
    logachu().debug('one');
    (await logachu.fromConfig()).debug('two');
    const config = await loadConfig();
    expect(config).toMatchObject({
      enabled: true,
      format: 'json',
      level: 'debug',
      configPath: join(cwd, 'logachu.config.json'),
    });
    const log = logachu({ format: 'text', level: 'info' });
    log.debug('no');
    log.info('three');
    expect(out.mock.calls).toHaveLength(3);
    expect(
      out.mock.calls.slice(0, 2).map(([line]) => JSON.parse(line).message)
    ).toEqual(['one', 'two']);
    expect(out.mock.calls[2][0]).toContain('INFO: three');
  });
  test('disabled loggers stay disabled across overrides, children and runtime level changes', () => {
    process.env.LOGACHU_ENABLED = 'false';
    const log = logachu({ transports: [{ type: 'console', level: 'trace' }] });
    log.level = 'trace';
    const fn = jest.fn();
    log.child({}).error('ignored', fn);
    expect(fn).not.toHaveBeenCalled();
    expect(log.isLevelEnabled('fatal')).toBe(false);
    expect(logachu({ enabled: true }).isLevelEnabled('fatal')).toBe(true);
  });
  test.each([
    ['LOGACHU_ENABLED', 'yes'],
    ['LOGACHU_LEVEL', 'low'],
    ['LOGACHU_FORMAT', 'xml'],
  ])('rejects invalid %s', async (key, value) => {
    process.env[key] = value;
    expect(() => logachu()).toThrow('Invalid');
    await expect(loadConfig()).rejects.toThrow('Invalid');
    expect(() =>
      logachu({ enabled: true, level: 'info', format: 'text' })
    ).not.toThrow();
  });
});

test('onError reports overflow once per flush window and recovers', async () => {
  const onError = jest.fn();
  const warn = jest
    .spyOn(process, 'emitWarning')
    .mockImplementation(() => undefined);
  const log = logachu({
    onError,
    transports: [{ type: 'file', path: 'bounded.log' }],
  });
  const child = log.child({ service: 'task' });
  const large = 'a'.repeat(4194304);
  child.warn(large);
  log.info(large);
  expect(onError).toHaveBeenCalledTimes(1);
  await expect(log.flush()).rejects.toBe(onError.mock.calls[0][0]);
  log.info('after');
  await log.flush();
  expect(await readFile(join(cwd, 'bounded.log'), 'utf8')).toContain('after');
  child.warn(large);
  await expect(log.shutdown()).rejects.toThrow('queue full');
  expect(onError).toHaveBeenCalledTimes(2);
  expect(warn).not.toHaveBeenCalled();
});
test.each(['throw', 'reject'])(
  'isolates handler failures (%s) while preserving the original error',
  async (mode) => {
    const warn = jest
      .spyOn(process, 'emitWarning')
      .mockImplementation(() => undefined);
    const onError = jest.fn((err: Error) => {
      expect(err).toBeDefined();
      if (mode === 'throw') throw Error('hook');
      return Promise.reject(Error('hook'));
    });
    const log = logachu({
      onError,
      transports: [
        { type: 'file', path: cwd },
        { type: 'file', path: 'working.log' },
      ],
    });
    log.info('ok');
    await expect(log.shutdown()).rejects.toMatchObject({ code: 'EISDIR' });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(onError.mock.calls[0][0]);
    expect(await readFile(join(cwd, 'working.log'), 'utf8')).toContain('ok');
  }
);
