import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { execFile, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

let app: string;

beforeAll(async () => {
  app = await mkdtemp(join(tmpdir(), 'logachu-consumer-'));
  await writeFile(
    join(app, 'package.json'),
    '{"private":true,"type":"module"}'
  );
  const archive = execFileSync(
    'npm',
    ['pack', '--silent', '--pack-destination', app],
    { cwd: resolve(__dirname, '../dist'), encoding: 'utf8' }
  ).trim();
  execFileSync(
    'npm',
    ['install', '--offline', '--no-audit', '--no-fund', './' + archive],
    { cwd: app }
  );
}, 30000);

afterAll(async () => {
  if (app) await rm(app, { recursive: true, force: true });
});

test.each(['README.md', 'LICENSE'])('ships the current %s', async (file) => {
  const installed = await readFile(
    join(app, 'node_modules/logachu', file),
    'utf8'
  );
  expect(installed).toBe(
    await readFile(resolve(__dirname, '..', file), 'utf8')
  );
});

function run(file: string, cwd = app) {
  return execFileSync(process.execPath, [file], { cwd, encoding: 'utf8' });
}

test('TypeScript consumers can import and require the installed package without runtime dependencies', async () => {
  await writeFile(
    join(app, 'consumer.mts'),
    `
    import Logachu, { loadConfig, logachu, logger as shared, defineConfig, type LogLevel } from 'logachu';
    const config = defineConfig({ level: 'debug', transports: [{ type: 'console' }] });
    shared.level = 'trace';
    if (!shared.isLevelEnabled('trace')) throw Error('Level check failed');
    shared.trace('before', () => ({phase:'startup'}));
    shared.level = 'silent';
    shared.fatal(new Error('muted'));
    shared.level = 'info';
    shared.child({service:'api'}).info('shared');
    const level: LogLevel = (await loadConfig()).level;
    if (logachu !== Logachu) throw new Error('Alias mismatch');
    const logger: Logachu = Logachu();
    logger.info(level);
    logachu(config).debug('inline');
  `
  );
  await writeFile(
    join(app, 'consumer.cts'),
    `
    import api = require('logachu');
    const logger = api.default();
    logger.child({service:'api'}).info(logger.level);
    api.logachu({ level: 'debug' }).debug('inline');
  `
  );
  execFileSync(
    process.execPath,
    [
      require.resolve('typescript/bin/tsc'),
      '--strict',
      '--module',
      'NodeNext',
      '--target',
      'ES2022',
      'consumer.mts',
      'consumer.cts',
    ],
    { cwd: app, stdio: 'inherit' }
  );
  for (const file of ['consumer.mjs', 'consumer.cjs']) {
    const output = run(file);
    expect(output).toContain('INFO: info');
    expect(output).toContain('"service":"api"');
    expect(output).toContain('DEBUG: inline');
  }
}, 30000);

describe.each(['json', 'js', 'ts'])('.%s config', (ext) => {
  beforeAll(async () => {
    await writeFile(
      join(app, 'logachu.config.' + ext),
      ext === 'json'
        ? JSON.stringify({ level: 'warn', transports: [{ type: 'file' }] })
        : `
      import { defineConfig } from 'logachu';
      const level${ext === 'ts' ? ': "warn"' : ''} = 'warn';
      export default defineConfig({ level, transports: [{ type: 'file' }] });
    `
    );
  });
  afterAll(async () => {
    await rm(join(app, 'logachu.config.' + ext), { force: true });
  });

  test.each(['mjs', 'cjs'])(
    'filters file logs via .%s entry',
    async (format) => {
      const source =
        format === 'mjs'
          ? "import logachu, { logger } from 'logachu'"
          : "const { logachu, logger } = require('logachu')";
      const file = 'logger.' + format;
      await writeFile(
        join(app, file),
        `${source};
      async function main() {
        if (logachu().level !== 'warn' || logger.level !== 'warn') throw Error('Config ignored');
        logger.info('hidden');
        logger.warn('visible');
        await logger.flush();
      }
      main();`
      );
      run(file);
      const log = join(app, 'logs/logachu.log');
      expect(await readFile(log, 'utf8')).toMatch(/^\[.+?\] WARN: visible\n$/);
      await rm(log);
    }
  );
});

test('prioritizes JS over TS and JSON in both APIs', async () => {
  const dir = await mkdtemp(join(app, 'priority-'));
  await writeFile(join(dir, 'logachu.config.json'), '{"level":"debug"}');
  await writeFile(
    join(dir, 'logachu.config.ts'),
    "export default {level:'error'};"
  );
  await writeFile(
    join(dir, 'logachu.config.js'),
    "export default {level:'warn'};"
  );
  await writeFile(
    join(dir, 'check.mjs'),
    `
    import logachu from 'logachu';
    import { fileURLToPath } from 'node:url';
    process.chdir(fileURLToPath(new URL('.', import.meta.url)));
    console.log(logachu().level, (await logachu.fromConfig()).level);
  `
  );
  expect(run(join(dir, 'check.mjs')).trim()).toBe('warn warn');
});

test('shares one lazy logger across ESM and CommonJS imports', async () => {
  await writeFile(
    join(app, 'logachu.config.js'),
    `
    globalThis.loaded = (globalThis.loaded ?? 0) + 1;
    export default { level: 'error' };
  `
  );
  try {
    await writeFile(
      join(app, 'shared.mjs'),
      `
      import { createRequire } from 'node:module';
      import { logger, logachu } from 'logachu';
      const other = createRequire(import.meta.url)('logachu').logger;
      if (globalThis.loaded || logger !== other) throw Error('Eager or duplicate logger');
      if (logger.level !== 'error') throw Error('Missing config');
      logger.level = 'debug';
      if (logachu().level !== 'error' || globalThis.loaded !== 1) throw Error('Incorrect cache');
      other.debug('shared');
    `
    );
    expect(run('shared.mjs')).toContain('DEBUG: shared');
  } finally {
    await rm(join(app, 'logachu.config.js'));
  }
});

test('can explicitly await a JS config with top-level await', async () => {
  const dir = await mkdtemp(join(app, 'async-'));
  await writeFile(
    join(dir, 'logachu.config.js'),
    "export default await Promise.resolve({ level: 'error' });"
  );
  await writeFile(
    join(dir, 'check.mjs'),
    `
    import logachu from 'logachu';
    import { fileURLToPath } from 'node:url';
    const logger = await logachu.fromConfig({ cwd: fileURLToPath(new URL('.', import.meta.url)) });
    console.log(logger.level);
  `
  );
  expect(run(join(dir, 'check.mjs')).trim()).toBe('error');
});

test('loads a TypeScript config when native stripping is disabled', async () => {
  const dir = await mkdtemp(join(app, 'fallback-'));
  await symlink(
    dirname(require.resolve('typescript/package.json')),
    join(app, 'node_modules/typescript'),
    'junction'
  );
  try {
    await writeFile(
      join(dir, 'logachu.config.ts'),
      `
      import { defineConfig } from 'logachu';
      const level: 'debug' = 'debug';
      export default defineConfig({level});
    `
    );
    const output = execFileSync(
      process.execPath,
      [
        '--no-experimental-strip-types',
        '-e',
        "require('logachu').logger.debug('fallback')",
      ],
      { cwd: dir, encoding: 'utf8' }
    );
    expect(output).toContain('DEBUG: fallback');
  } finally {
    await rm(join(app, 'node_modules/typescript'), { force: true });
  }
});

test('installed package resumes a rotated file across process restarts', async () => {
  const cwd = await mkdtemp(join(app, 'rotate-'));
  await writeFile(
    join(cwd, 'logachu.config.json'),
    JSON.stringify({
      name: 'app-name',
      transports: [
        {
          type: 'file',
          path: 'logs',
          filename: '{name}-logs-{index}.log',
          rotation: { maxLines: 1000, maxSize: '10MB' },
          retention: { maxFiles: 3, compress: true },
        },
      ],
    })
  );
  const source = `
    import {logger} from 'logachu';
    for(let i=0; i<501; i++) logger.info(String(i));
    await logger.flush();
  `;
  for (let n = 0; n < 2; n++)
    execFileSync(process.execPath, ['--input-type=module', '-e', source], {
      cwd,
    });
  const archive = await readFile(join(cwd, 'logs/app-name-logs-1.log.gz'));
  expect(gunzipSync(archive).toString().trim().split('\n')).toHaveLength(1000);
  expect(
    (await readFile(join(cwd, 'logs/app-name-logs-2.log'), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => line.split('INFO: ')[1])
  ).toEqual(['499', '500']);
});

test('concurrent worker processes use separate file series', async () => {
  const cwd = await mkdtemp(join(app, 'workers-'));
  const source = `
    const {logachu} = require('logachu');
    const logger=logachu({transports:[{type:'file',path:'logs',filename:'worker-{pid}-{index}.log',rotation:{maxLines:1000}}]});
    for(let i=1;i<=1001;i++) logger.info(String(i));
    logger.flush().then(()=>console.log(process.pid));
  `;
  const workers = await Promise.all(
    [1, 2].map(() =>
      promisify(execFile)(process.execPath, ['-e', source], { cwd })
    )
  );
  for (const { stdout } of workers) {
    const prefix = join(cwd, 'logs', 'worker-' + stdout.trim());
    expect(
      (await readFile(prefix + '-1.log', 'utf8')).trim().split('\n')
    ).toHaveLength(1000);
    expect(await readFile(prefix + '-2.log', 'utf8')).toMatch(
      /^\[.+\] INFO: 1001\n$/
    );
  }
});

test('installed logger drains rotated JSON on SIGTERM before exiting', async () => {
  const cwd = await mkdtemp(join(app, 'shutdown-'));
  await writeFile(
    join(cwd, 'logachu.config.json'),
    JSON.stringify({
      format: 'json',
      redact: true,
      transports: [
        {
          type: 'file',
          path: 'events.log',
          rotation: { maxLines: 1000 },
          retention: { compress: true },
        },
      ],
    })
  );
  const source = `
 import {logger} from 'logachu';
 const child=logger.child({service:'api',password:'private'});
 const timer=setInterval(()=>{},1000);
 process.once('SIGTERM',async()=>{
   clearInterval(timer);
   for(let i=0;i<=1000;i++) child.info('received',{id:BigInt(i)});
   await logger.shutdown();
   process.exit(0);
 });
 process.kill(process.pid,'SIGTERM');
 `;
  await promisify(execFile)(
    process.execPath,
    ['--input-type=module', '-e', source],
    { cwd, timeout: 5000 }
  );
  const first = gunzipSync(
    await readFile(join(cwd, 'events-1.log.gz'))
  ).toString();
  const last = await readFile(join(cwd, 'events-2.log'), 'utf8');
  expect(first + last).not.toContain('private');
  expect(
    (first + last)
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).id)
  ).toEqual(Array.from({ length: 1001 }, (_, i) => String(i)));
  expect(JSON.parse(last)).toMatchObject({
    service: 'api',
    password: '[REDACTED]',
  });
}, 10000);

test('shutdown waits for buffered console output without closing application streams', async () => {
  const source = `
 const { logger }=require('logachu');
 logger.info('x'.repeat(400000));
 logger.fatal('y'.repeat(400000));
 logger.shutdown().then(()=>{
   if (!process.stdout.writable || !process.stderr.writable) process.exit(1);
   process.exit(0);
 });
 `;
  const { stdout, stderr } = await promisify(execFile)(
    process.execPath,
    ['-e', source],
    { cwd: app }
  );
  expect(stdout.endsWith('x'.repeat(400000) + '\n')).toBe(true);
  expect(stderr.endsWith('y'.repeat(400000) + '\n')).toBe(true);
});

async function examplesFrom(page: string, language: 'js' | 'json') {
  const contents = await readFile(
    resolve(__dirname, '../docs/content', page + '.md'),
    'utf8'
  );
  return Array.from(
    contents.matchAll(/^```(js|json)\b[^\n]*\n([\s\S]*?)^```/gm)
  )
    .filter(([, lang]) => lang === language)
    .map((match) => match[2]);
}

test('documentation quick starts work as ESM and CommonJS with the example config', async () => {
  const cwd = await mkdtemp(join(app, 'guide-'));
  const [esm, cjs] = await examplesFrom('guide/start', 'js');
  const [config] = await examplesFrom('guide/start', 'json');
  await writeFile(join(cwd, 'logachu.config.json'), config);
  for (const [name, source] of [
    ['app.mjs', esm],
    ['app.cjs', cjs],
  ]) {
    await writeFile(join(cwd, name), source);
    expect(run(name, cwd)).toContain('INFO: Import complete');
  }
  const file = await readFile(join(cwd, 'logs/import.log'), 'utf8');
  expect(
    file
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
  ).toMatchObject([
    { message: 'Import complete', rows: 240 },
    { message: 'Import complete', rows: 240 },
  ]);
});

test('documented rotation example writes exactly 1000, 1000 and 1 records', async () => {
  const cwd = await mkdtemp(join(app, 'rotation-guide-'));
  const [config] = await examplesFrom('guide/rotation', 'json');
  const [script] = await examplesFrom('guide/rotation', 'js');
  await writeFile(join(cwd, 'logachu.config.json'), config);
  await writeFile(join(cwd, 'app.mjs'), script);
  run('app.mjs', cwd);
  for (const [index, count] of [1000, 1000, 1].entries()) {
    const lines = await readFile(
      join(cwd, 'logs', 'orders-logs-' + (index + 1) + '.log'),
      'utf8'
    );
    expect(lines.trim().split('\n')).toHaveLength(count);
  }
});

test('documented redaction output matches the installed logger', async () => {
  const [script] = await examplesFrom('guide/metadata', 'js');
  const [output] = await examplesFrom('guide/metadata', 'json');
  await writeFile(join(app, 'redaction.mjs'), script);
  const record = JSON.parse(run('redaction.mjs'));
  expect(record).toEqual({
    ...JSON.parse(output),
    timestamp: expect.any(String),
  });
});
