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
