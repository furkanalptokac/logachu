import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe.each(['esm', 'cjs'])('%s bundle', (format) => {
  const esm = format === 'esm';
  const entry = join(
    __dirname,
    '../dist',
    esm ? 'esm/index.js' : 'cjs/index.cjs'
  );

  test.each(['js', 'ts'])(
    'loads .%s config and writes filtered logs',
    async (ext) => {
      const cwd = await mkdtemp(join(tmpdir(), 'logachu-'));
      try {
        await writeFile(join(cwd, 'package.json'), '{"type":"module"}');
        await writeFile(
          join(cwd, 'logachu.config.' + ext),
          `
        const level${ext === 'ts' ? ': string' : ''} = 'warn';
        export default { level, transports: [{ type: 'file' }] };
      `
        );
        const source = esm
          ? 'import Logachu from ' + JSON.stringify(entry)
          : 'const { default: Logachu } = require(' +
            JSON.stringify(entry) +
            ')';
        // Wait for Node to drain pending file writes before reading the log.
        execFileSync(
          process.execPath,
          [
            esm ? '--input-type=module' : '--input-type=commonjs',
            '-e',
            `${source};
        Logachu.fromConfig().then(logger => {
          logger.info('hidden');
          logger.warn('visible');
        });`,
          ],
          { cwd }
        );
        const log = await readFile(join(cwd, 'logs/logachu.log'), 'utf8');
        expect(log).toMatch(/^\[.+?\] WARN: visible\n$/);
      } finally {
        await rm(cwd, { recursive: true, force: true });
      }
    }
  );
});
