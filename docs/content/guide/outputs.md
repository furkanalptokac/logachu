# Levels and outputs

A transport is a destination. Each destination can filter the same event independently. The logger formats a record only when at least one transport accepts it.

## Route by severity

```js
import logachu from 'logachu';

const log = logachu({
  level: 'info',
  format: 'json',
  transports: [
    { type: 'console', level: 'debug', format: 'text', colorize: true },
    { type: 'file', path: './logs/app.log' },
    { type: 'file', level: 'error', path: './logs/errors.log' },
  ],
});

log.debug('Cache miss');
log.info('Report queued', { jobId: 7 });
log.error('Report failed', new Error('Missing input'));
await log.shutdown();
```

| Call | Console | app.log | errors.log |
| --- | --- | --- | --- |
| `trace()` | – | – | – |
| `debug()` | stdout | – | – |
| `info()` | stdout | JSON | – |
| `warn()` | stderr | JSON | – |
| `error()` | stderr | JSON | JSON |
| `fatal()` | stderr | JSON | JSON |

A threshold includes its own severity and every level below it in this table. `fatal()` leaves the application running.

## Change the threshold

`log.level = 'warn'` changes the minimum for transports without an explicit level. In the example, only `app.log` inherits this change. The console stays at `debug`.

`log.level = 'silent'` disables every destination on that logger. Set a single transport to `silent` to disable only that destination. Existing children keep their own levels.

## Check a level

Use `isLevelEnabled()` before expensive diagnostic work. It considers transport overrides and returns false for a silent or closed logger. It checks filtering only. It cannot predict disk errors or queue capacity.

```js
import { logger } from 'logachu';

if (logger.isLevelEnabled('debug')) {
  logger.debug('Memory usage', process.memoryUsage());
}
```

## Lazy metadata

Pass a synchronous function as the second argument to any log method. Logachu calls it once per accepted event, even with several destinations. When every transport filters the event, it skips the function entirely.

```js
import { logger } from 'logachu';

logger.debug('Memory usage', () => ({ memory: process.memoryUsage() }));
```

The result follows the same merging, serialization and redaction rules as ordinary metadata. If the function throws, the event retains its message with `metadata: '[Unserializable]'`. Async callbacks are unsupported.

## Text and JSON

Text uses a UTC timestamp, an uppercase severity, the message and optional serialized metadata. `colorize` adds ANSI colors to console text.

In v0.2.0, `format: 'json'` writes one JSON object per line. Metadata fields sit alongside `timestamp`, `level` and `message`. Those keys and `toJSON` are reserved at the top level. JSON output ignores `colorize`. A transport's format takes precedence over the logger format.

Use [redaction](metadata.md#redaction) to keep sensitive fields out of both formats.
