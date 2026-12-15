# Logachu

Node.js logging with text and JSON output, sensitive field redaction and rotating files. Logachu runs inside your app, supports TypeScript, ESM and CommonJS, and has no required runtime dependencies.

[Documentation](https://furkanalptokac.github.io/logachu/) · [Examples](https://furkanalptokac.github.io/logachu/examples/) · [API](https://furkanalptokac.github.io/logachu/reference/api/) · [Releases](https://github.com/furkanalptokac/logachu/releases)

## Install

Use Node.js 18 or later. Choose one package manager.

```sh
npm install logachu
yarn add logachu
pnpm add logachu
```

## Quick start

```js
import { logger } from 'logachu';

logger.info('Import complete', { rows: 240 });
```

```text
[2026-12-15T09:30:00.000Z] INFO: Import complete {"rows":240}
```

For CommonJS, use `const { logger } = require('logachu')`. The shared logger starts on first use and defaults to console output at level `info`.

## Configure once

Create `logachu.config.js`, `logachu.config.ts` or `logachu.config.json` in the directory where you start Node. Logachu uses the first match in that order. This example uses v0.2.0.

```ts
// logachu.config.ts
import { defineConfig } from 'logachu';

export default defineConfig({
  name: 'orders',
  defaults: { service: 'orders' },
  redact: true,
  transports: [
    { type: 'console', colorize: true },
    {
      type: 'file',
      path: './logs',
      filename: '{name}-{index}.log',
      format: 'json',
      rotation: { maxLines: 1000 },
      retention: { maxFiles: 10, compress: true },
    },
  ],
});
```

```js
import { logger } from 'logachu';

const job = logger.child({ jobId: 42 });
job.info('Started');
job.debug('Memory usage', () => ({ memory: process.memoryUsage() }));
job.info('Finished', { rows: 240 });
await logger.shutdown();
```

Children share the parent's file queue. Lazy metadata runs only when an output accepts the event. Redaction matches field names. Keep secrets out of messages and stack traces.

For long-running applications, call `shutdown()` once after work stops. Use `flush()` between batches to keep logging. Each file queue holds 4 MiB. Overflow drops new records and rejects the next flush or shutdown.

- [Config files, environment variables and TypeScript requirements](https://furkanalptokac.github.io/logachu/guide/configuration/)
- [Log levels and lazy metadata](https://furkanalptokac.github.io/logachu/guide/outputs/)
- [File rotation and retention](https://furkanalptokac.github.io/logachu/guide/rotation/)
- [Write errors and shutdown](https://furkanalptokac.github.io/logachu/guide/shutdown/)
- [Upgrading from v0.1.0](https://furkanalptokac.github.io/logachu/reference/upgrade/)

## License

MIT
