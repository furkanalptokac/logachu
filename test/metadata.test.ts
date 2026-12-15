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
