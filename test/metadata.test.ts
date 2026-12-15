import logachu, { logger } from '../src';

afterEach(() => {
  jest.restoreAllMocks();
});

test('logs Error with code, stack, custom properties and nested cause', () => {
  const out = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const cause = new TypeError('invalid');
  const err = Object.assign(new Error('failed'), {
    code: 'EIO',
    cause,
    attempt: 2,
  });
  const log = logachu({ format: 'json' });
  log.error(err, { id: 3 });
  log.error('write', err);
  for (const [line] of out.mock.calls) {
    const record = JSON.parse(line);
    expect(record.error).toMatchObject({
      name: 'Error',
      message: 'failed',
      code: 'EIO',
      attempt: 2,
      stack: err.stack,
      cause: { name: 'TypeError', message: 'invalid', stack: cause.stack },
    });
  }
  expect(JSON.parse(out.mock.calls[0][0])).toMatchObject({
    message: 'failed',
    id: 3,
  });
  expect(JSON.parse(out.mock.calls[1][0]).message).toBe('write');
});

test('preserves errors nested inside arrays and stops cyclic causes', () => {
  const out = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const err = new Error('bad');
  Object.defineProperty(err, 'cause', { value: err });
  logger.error('batch', { failures: [err] });
  expect(out.mock.calls[0][0]).toContain('"cause":"[Circular]"');
  expect(out.mock.calls[0][0]).toContain('"message":"bad"');
  expect(Object.keys(err)).toEqual([]);
});

test.each(['text', 'json'] as const)(
  'masks nested fields and custom error properties in %s without mutating inputs',
  (format) => {
    const out = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const user = Object.freeze({ Password: 'raw', email: 'raw', id: 1 });
    const err = Object.assign(new Error('denied'), { token: 'raw' });
    const log = logachu({ format, redact: ['email'] });
    log.error(err, {
      users: [user],
      headers: { Authorization: 'raw', 'X-API-Key': 'raw' },
      request: { toJSON: () => ({ token: 'raw' }), cookie: 'raw' },
    });
    const line = out.mock.calls[0][0];
    expect(line).not.toContain('raw');
    expect(line.match(/\[REDACTED\]/g)).toHaveLength(6);
    expect(line).toContain('"id":1');
    expect(user.Password).toBe('raw');
    expect(err.token).toBe('raw');
  }
);

test('skips sensitive getters and preserves opt-out behavior', () => {
  const out = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  logachu({ redact: true }).info('test', {
    get password() {
      throw Error('should not read');
    },
  });
  logachu({ redact: false }).info('test', { password: 'original' });
  expect(out.mock.calls[0][0]).toContain('[REDACTED]');
  expect(out.mock.calls[1][0]).toContain('original');
});

test.each(['text', 'json'] as const)(
  'safely serializes cycles, BigInt and throwing properties in %s',
  (format) => {
    const out = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const common = { id: BigInt('9007199254740993') };
    const list: unknown[] = [];
    list.push(list);
    const log = logachu({ format });
    log.info('ok', {
      list,
      a: common,
      b: common,
      date: new Date(0),
      get bad() {
        throw new Error('no');
      },
      toJSON() {
        throw Error('no');
      },
    });
    const line = out.mock.calls[0][0];
    const fields = JSON.parse(line.slice(line.indexOf('{')));
    expect(fields).toMatchObject({
      list: ['[Circular]'],
      a: { id: '9007199254740993' },
      b: { id: '9007199254740993' },
      date: new Date(0).toISOString(),
      bad: '[Unserializable]',
    });
  }
);

test('bounds large graphs and recovers from unreadable metadata', () => {
  const out = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const log = logachu({ format: 'json' });
  let deep: unknown = 0;
  for (let i = 0; i < 10000; i++) deep = { deep };
  log.info('large', { deep, items: Array(20000).fill(1) });
  log.info(
    'proxy',
    new Proxy(
      {},
      {
        ownKeys() {
          throw Error('no');
        },
      }
    )
  );
  log.info('next');
  const lines = out.mock.calls.map(([line]) => JSON.parse(line));
  expect(JSON.stringify(lines[0].deep)).toContain('[Truncated]');
  expect(lines[0].items.pop()).toBe('[Truncated]');
  expect(lines[1]).toMatchObject({
    message: 'proxy',
    metadata: '[Unserializable]',
  });
  expect(lines[2].message).toBe('next');
});

test('handles an unreadable error message and skips filtered getters', () => {
  const out = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const get = jest.fn(() => {
    throw Error('oops');
  });
  const log = logachu({ format: 'json' });
  log.debug(
    'skipped',
    Object.defineProperty({}, 'field', { get, enumerable: true })
  );
  expect(get).not.toHaveBeenCalled();
  log.error(Object.defineProperty(new Error(), 'message', { get }));
  expect(JSON.parse(out.mock.calls[0][0]).error.message).toBe(
    '[Unserializable]'
  );
});
