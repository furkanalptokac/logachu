import Logachu, { loadConfig, logachu } from '../src';
import { mkdtemp, rm } from 'node:fs/promises';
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
