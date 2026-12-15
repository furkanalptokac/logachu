# Logger API

Use the same exports with `import` or `require('logachu')`. The ESM and CommonJS entry points share a single logger instance.

## Shared logger

```ts
import { logger } from 'logachu';

logger.info('Service ready');
```

`logger` initializes lazily. Its type exposes the public instance methods. Accessing `level` also triggers initialization. When you need configuration validation during startup, create an independent logger before accepting work.

## Independent loggers

```ts
import logachu, { type Logachu, type LogachuConfig } from 'logachu';

const options: LogachuConfig = { level: 'warn', format: 'json' };
const log: Logachu = logachu(options);
log.warn('Connection slow', { elapsedMs: 1200 });
```

`logachu(options?: LogachuConfig): Logachu` creates a synchronous, independent instance. The default export and the named `logachu` export refer to the same factory. Passing options overrides discovered defaults.

## Configuration helpers

| Function | Result |
| --- | --- |
| `defineConfig(config)` | Returns its input with inferred TypeScript types |
| `loadConfig({ cwd }?)` | Promise for resolved settings, including `configPath` when found |
| `logachu.loadConfig({ cwd }?)` | Same function as the named `loadConfig` export |
| `logachu.fromConfig({ cwd }?)` | Promise for an independent logger |

Both asynchronous functions accept an optional `LoadOptions` object with `cwd?: string`. See [configuration](../guide/configuration.md).

## Instance methods

The shared logger, independent instances and children support the same calls.

| Member | Behavior |
| --- | --- |
| `level: LogLevel` | Read or change the minimum level for this instance |
| `isLevelEnabled(level)` | True if any destination accepts this severity on this logger |
| `trace(message, meta?)` | Detailed diagnostic event |
| `debug(message, meta?)` | Debug event |
| `info(message, meta?)` | Informational event |
| `warn(message, meta?)` | Warning |
| `error(message, meta?)` | Failure with optional Error details |
| `fatal(message, meta?)` | Critical failure. The caller decides whether to exit. |
| `child(fields)` | Return a new logger sharing the family’s outputs |
| `flush()` | Promise for completion of pending file writes |
| `shutdown()` | Promise for final shutdown of the entire family |

Log methods return `void`. Supply a string message and optional metadata as a record or [synchronous function](../guide/outputs.md#lazy-metadata). `error()` and `fatal()` also accept an Error as the first argument or as the second argument after a message. See [error examples](../guide/metadata.md#preserve-error-details).

## Public types

```ts
import type {
  Logachu, LogachuConfig, LogLevel, LogFormat, Meta, LogMeta,
  TransportConfig, ConsoleTransportConfig, FileTransportConfig,
  RotationConfig, RetentionConfig, LoadOptions, ResolvedConfig,
} from 'logachu';
```

Use [config options](options.md) for field types, defaults and validation constraints.
