# Logachu

Logachu is a logging library for Node.js. It runs inside your application and
writes timestamped messages to the console, a file, or both.

Import the shared logger wherever you need it. With the default settings,
Logachu writes `info`, `warn`, `error` and `fatal` messages to the console.

```ts
import { logger } from 'logachu';

logger.info('Import complete', { rows: 240, skipped: 3 });
```

```text
[2026-12-12T09:15:42.031Z] INFO: Import complete {"rows":240,"skipped":3}
```

[Install](#install) · [Log levels](#log-levels) · [Output](#output-formats) · [Redaction](#sensitive-fields) · [Child loggers](#child-loggers) · [Configuration](#configuration) · [File output](#file-output) · [Rotation](#rotation-and-retention) · [API](#api)

## Install

**Runtime** — Node.js 18 or later, with ES modules or CommonJS.

Choose your package manager.

**npm**

```sh
npm install logachu
```

**Yarn**

```sh
yarn add logachu
```

**pnpm**

```sh
pnpm add logachu
```

## CommonJS

For CommonJS, use the same shared logger through `require`.

```js
const { logger } = require('logachu');

logger.info('Import complete', { rows: 240, skipped: 3 });
```

## Log levels

The configured level is the default minimum severity for each destination. At the default
level of `info`, the first call below is skipped.

```ts
import { logger } from 'logachu';

logger.debug('Reading batch', { batch: 4 });
logger.info('Batch processed', { rows: 100 });
logger.warn('Skipped duplicate row', { row: 17 });
logger.error('Import failed', { reason: 'Missing required column' });
```

| Minimum level | Messages written |
| --- | --- |
| `trace` | Every message |
| `debug` | Debug and above |
| `info` (default) | Info and above |
| `warn` | Warnings and above |
| `error` | Error and fatal |
| `fatal` | Fatal only |
| `silent` | No messages |

Console output sends `trace`, `debug` and `info` to stdout and higher levels
to stderr. `fatal()` accepts the same arguments as `error()` and leaves
process shutdown to the application. Setting the logger to `silent` mutes
all of its transports, including those with explicit thresholds.

## Output formats

Timestamps are UTC. Output defaults to text. Set `format: 'json'` on the
logger or any transport for newline-delimited JSON. A transport setting
takes precedence. JSON output never includes ANSI colors.

```ts
import logachu from 'logachu';

const log = logachu({ format: 'json' });
log.info('Import complete', { rows: 240 });
```

```json
{"timestamp":"2026-12-12T09:15:42.031Z","level":"info","message":"Import complete","rows":240}
```

JSON reserves `timestamp`, `level`, `message` and `toJSON` at the top level.

### Errors and metadata

Pass an Error directly to `logger.error(err)`, provide a message with
`logger.error('Import failed', err)`, or include errors in metadata.
Direct errors appear under `error`. Logachu preserves the name, message,
stack, code, cause chain and enumerable custom fields. Error messages
and stack traces can contain sensitive data.

Metadata uses enumerable string keys. Dates use ISO strings, BigInt values
use decimal strings, cycles become `[Circular]` and unreadable values become
`[Unserializable]`. Custom `toJSON` methods are skipped. Logachu marks
truncated branches with `[Truncated]` at 32 levels or after 10,000 fields
and array items per metadata object passed to the logger.

### Sensitive fields

Set `redact: true` to replace sensitive metadata values with `[REDACTED]`
in both formats. Matching is case-insensitive at every depth, including
arrays and error properties. Built-in keys are `password`, `secret`, `token`,
`authorization`, `cookie`, `set-cookie`, `apiKey`, `api_key`, `x-api-key`,
`accessToken`, `access_token`, `refreshToken` and `refresh_token`.

Use `redact: ['email', 'cardNumber']` to extend that list. Redaction is off
by default. Only exact field names match. Keep secrets out of free text,
including log messages, exception messages and stack traces.

## Configuration

Put **one** configuration file in the directory where you start Node.js.
The shared logger loads it on first use. If several files exist, the first
match wins.

| Priority | File | Format |
| --- | --- | --- |
| 1 | `logachu.config.js` | ES module or CommonJS, following your project's module type |
| 2 | `logachu.config.ts` | TypeScript with a default export |
| 3 | `logachu.config.json` | Plain JSON |

The synchronous API caches the lookup, including a missing file. Restart
the process after editing the configuration. Invalid levels and transports
raise an error during initialization.

### TypeScript or ES modules

Save this as `logachu.config.ts` or as `logachu.config.js` in an ES module
project. The optional `defineConfig` helper provides editor suggestions and
type checking in TypeScript.

```ts
import { defineConfig } from 'logachu';

export default defineConfig({
  level: 'debug',
  transports: [
    { type: 'console' },
    { type: 'file', path: './logs/import.log' },
  ],
});
```

With this configuration, `logger.debug('Reading batch')` writes to both
the console and `logs/import.log`. You can keep the same logger imports
throughout your application.

### CommonJS

In a CommonJS project, use `module.exports` in `logachu.config.js`.

```js
module.exports = {
  level: 'warn',
  transports: [{ type: 'console' }],
};
```

### JSON

To write only errors to a file, save this as `logachu.config.json`.

```json
{
  "level": "error",
  "transports": [{ "type": "file", "path": "./logs/errors.log" }]
}
```

### Loading JavaScript and TypeScript

JavaScript and TypeScript configuration files execute as application code.
Start Logachu in a trusted working directory and avoid using the logger
inside its own configuration.

- For synchronous loading, export a plain object. On Node.js 18, install
  `typescript` at runtime for ES module or TypeScript configurations.
  Node.js 24 can load TypeScript with erasable types directly. Other syntax
  or module formats may still require `npm install typescript`.
- For a JavaScript config that uses top-level `await`, initialize an
  independent logger with `await logachu.fromConfig()`. Use that instance
  throughout the application.

## Independent loggers

Use the shared `logger` when several modules write to the same destinations.
Call `logachu(options)` when a task needs its own level or output file.

```ts
import logachu from 'logachu';

const report = logachu({
  level: 'info',
  transports: [{ type: 'file', path: './logs/reports.log' }],
});

report.info('Report generated', { pages: 12 });
await report.flush();
```

Inline options override the corresponding file settings. A supplied
`transports` array replaces the entire list and must contain at least one
destination. Changing `report.level` affects only that instance.

### Child loggers

```ts
import { logger } from 'logachu';

const payment = logger.child({ service: 'payment' });
const request = payment.child({ requestId: 'abc-123' });
request.info('Payment completed', { amount: 1500 });
```

Each child snapshots its metadata and initial level. Changing its level
leaves other loggers alone. Fields on a log call override child fields,
which override parent fields. Merging is shallow. The family shares file
queues and rotation state. Flushing any member waits for the whole family.

## File output

A file transport appends to `./logs/logachu.log` unless you specify a
`path`. Relative paths resolve against the config directory, or the working
directory for inline options. Logachu creates missing parent directories.

Writes are asynchronous and batched in order per file transport. Use one
logger per file when ordering matters. Separate instances and processes
have independent queues.

### Rotation and retention

To write 1,000 records per file, set `rotation.maxLines`. With a
`filename` template, `path` is the directory. Without a template, `path`
is a complete file path and Logachu adds a numeric suffix when rotating.

```ts
import { defineConfig } from 'logachu';

export default defineConfig({
  name: 'app-name',
  level: 'info',
  transports: [
    { type: 'console', level: 'debug', colorize: true },
    {
      type: 'file',
      path: './logs',
      filename: '{name}-logs-{index}.log',
      rotation: { maxLines: 1000 },
    },
    { type: 'file', level: 'error', path: './logs/errors.log' },
  ],
});
```

The console shows debug and above with ANSI colors. The numbered files receive
`info` and above. Errors and fatal messages also go to `errors.log`.
A transport's explicit level overrides the logger level unless the logger
is set to `silent`.

| Record in the numbered series | Output |
| --- | --- |
| 1–1,000 | `logs/app-name-logs-1.log` |
| 1,001–2,000 | `logs/app-name-logs-2.log` |
| 2,001 | `logs/app-name-logs-3.log` |

To limit both disk use and file age, replace the numbered file transport
with the following object.

```ts
{
  type: 'file',
  path: './logs',
  filename: '{name}-{date}-{index}.log',
  rotation: { maxLines: 1000, maxSize: '10MB', interval: 'daily' },
  retention: { maxFiles: 30, maxAge: '7d', compress: true },
}
```

The first limit reached wins. Logachu opens the next file when another
record arrives. On restart it resumes the highest numbered file in the
current period, counting existing lines once if needed.

| Option | Behavior |
| --- | --- |
| `maxLines` | Positive record count. Embedded line breaks are escaped in rotating files. |
| `maxSize` | Positive byte count or integer with `B`, `KB`, `MB`, or `GB` (powers of 1024). Includes UTF-8 encoding and newline. A single oversized record gets its own file. |
| `interval` | `hourly` or `daily`, based on the UTC timestamp of each record. |
| `maxFiles` | Maximum number of files in the series, including the active file. |
| `maxAge` | Maximum age of closed files since last modification. Use an integer followed by `s`, `m`, `h`, or `d`. |
| `compress` | Stream closed files to gzip archives. Keep the original if archive creation fails. |

The filename supports `{name}` (default `logachu`), `{pid}` (process ID),
`{date}` (UTC YYYY-MM-DD), `{hour}` (UTC 00–23 for hourly rotation), and
`{index}` (starts at 1). Rotation adds missing index and interval tokens
before the extension. Including `{date}` starts a new series each UTC day.

**Reserve a distinct filename prefix for each destination.** Retention
requires rotation and an alphanumeric prefix before the first variable
date, hour, or index. It can delete existing files matching the series,
including archives from earlier runs. Cleanup runs on writes, not on a
background timer. With no retention settings, Logachu keeps all files.

Use `{pid}` in the filename when multiple processes write to one directory.
Each process manages its own series and retention. Use external cleanup for
series left by exited workers. Concurrent writers to the same series are
unsupported.

### Shutdown and write errors

Use `flush()` between batches to wait for file writes and continue logging.
At shutdown, stop accepting work and finish ongoing requests first. Then
call `shutdown()` once per independent logger. It waits for file writes,
rotation, compression and buffered stdout/stderr writes for console outputs.
The parent and all children ignore new messages once shutdown begins.
Repeated calls share the same promise, including any failure.

Logachu installs no signal handlers. Call `shutdown()` from your existing
shutdown handler or at the end of a CLI and let Node exit naturally.

```js
import { logger } from 'logachu';

logger.info('Import finished');

try {
  await logger.shutdown();
} catch (error) {
  console.error('Could not write all log entries', error);
  process.exitCode = 1;
}
```

Each file transport accepts up to **4 MiB** of pending UTF-8 data, including
in-flight writes. When the queue is full, that transport drops new lines
that would exceed the limit. For large imports, flush between batches.

The first overflow or write failure emits a process warning and makes the
next `flush()` or `shutdown()` reject. Failed writes are not retried.
`flush()` waits for file writes and rotation. Only `shutdown()` also waits
for buffered console writes. Neither calls `fsync`.

## API

| Export or method | Purpose |
| --- | --- |
| `logger` | Shared logger, initialized on first use |
| `logachu(options?)` | Create an independent logger synchronously. Available as the default or a named export. |
| `defineConfig(config)` | Return the supplied config with TypeScript inference |
| `await loadConfig(options?)` | Read resolved settings without creating a logger |
| `await logachu.fromConfig(options?)` | Create an independent logger from a specified directory |
| `logger.level` | Read or change the minimum severity at runtime |
| `trace()`, `debug()`, `info()`, `warn()`, `error()`, `fatal()` | Logger methods that accept a message and optional metadata |
| `logger.child(fields)` | Bind metadata and reuse existing outputs |
| `await logger.flush()` | Wait for pending file writes across a logger family |
| `await logger.shutdown()` | Stop logging and drain the family's outputs |

Both asynchronous configuration APIs default to `process.cwd()`. To load
settings from another directory, pass `{ cwd: './config' }`.

## Build a local package

From the repository root, use the Node.js version in `.nvmrc` and Yarn Classic.

```sh
nvm use
yarn install --frozen-lockfile
yarn test
npm pack ./dist
```

The test command builds the release, checks package size, and tests the
packed library in a temporary application. The final command writes the
installable `.tgz` archive to the repository root.

Run `yarn test:stress` to compare plain, rotated, and gzip output on your
machine. Each case writes 100,000 numbered records, flushes every 10,000
records, then checks file counts and record order.

## License

Released under the MIT license.
