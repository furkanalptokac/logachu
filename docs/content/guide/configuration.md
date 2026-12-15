# Configuration

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

Put one config file in the directory where Node starts. Logachu checks `process.cwd()`, which can differ from the directory containing your entry file. It does not walk up the directory tree.

## File discovery

Logachu stops at the first match in this order.

1. `logachu.config.js` uses your project's ES module or CommonJS convention.
2. `logachu.config.ts` exports a TypeScript configuration.
3. `logachu.config.json` holds plain data and needs no compiler.

The shared logger initializes when you first access it. The synchronous API caches discovery, including an absent file. Restart the process after editing the file.

<Tabs>
<TabItem value="TypeScript" label="TypeScript">

```ts title="logachu.config.ts"
import { defineConfig } from 'logachu';

export default defineConfig({
  level: 'debug',
  transports: [
    { type: 'console', colorize: true },
    { type: 'file', level: 'warn', path: './logs/warnings.log' },
  ],
});
```

</TabItem>
<TabItem value="ES modules" label="ES modules">

```js title="logachu.config.js"
export default {
  level: 'debug',
  transports: [
    { type: 'console', colorize: true },
    { type: 'file', level: 'warn', path: './logs/warnings.log' },
  ],
};
```

</TabItem>
<TabItem value="CommonJS" label="CommonJS">

```js title="logachu.config.js"
module.exports = {
  level: 'debug',
  transports: [
    { type: 'console', colorize: true },
    { type: 'file', level: 'warn', path: './logs/warnings.log' },
  ],
};
```

</TabItem>
<TabItem value="JSON" label="JSON">

```json title="logachu.config.json"
{
  "level": "debug",
  "transports": [
    { "type": "console", "colorize": true },
    { "type": "file", "level": "warn", "path": "./logs/warnings.log" }
  ]
}
```

</TabItem>
</Tabs>

These four alternatives send debug and higher levels to the console. Only warnings and higher levels reach the file.

## Inline overrides

```js
import logachu from 'logachu';

const audit = logachu({
  level: 'info',
  transports: [{ type: 'file', path: './logs/audit.log' }],
});

audit.info('Role changed', { accountId: 42 });
await audit.shutdown();
```

`logachu(options)` starts with discovered settings. Inline options override matching keys. A supplied `transports` array replaces the whole list, so the example above only writes to the audit file. Set at least one destination.

## Environment variables

```sh
LOGACHU_LEVEL=warn LOGACHU_FORMAT=json LOGACHU_ENABLED=true node app.mjs
```

For each setting, inline options take precedence over environment variables, followed by the config file and built-in defaults. Each new logger reads the environment once. Changes do not reconfigure existing loggers.

| Variable | Accepted values |
| --- | --- |
| `LOGACHU_LEVEL` | A [log level](outputs.md), such as `debug`, `info` or `silent` |
| `LOGACHU_FORMAT` | `json` or `text` |
| `LOGACHU_ENABLED` | `true` or `false` |

Explicit transport levels and formats still override logger settings. Setting `enabled: false` disables all destinations, including children, even if the logger level later changes. Invalid settings fail during initialization.

## Another directory

```js
import logachu, { loadConfig } from 'logachu';

const cwd = './config';
const settings = await loadConfig({ cwd });
console.log(settings.configPath ?? 'Using defaults');

const log = await logachu.fromConfig({ cwd });
log.info('Worker ready');
await log.shutdown();
```

`loadConfig()` lets you inspect resolved settings. `fromConfig()` creates an independent logger. Both default to the current working directory. Paths in discovered files resolve relative to the configuration file. Inline paths resolve relative to the working directory.

## TypeScript and async modules

`defineConfig()` provides type inference. It returns the object unchanged. Validation takes place when the configuration loads.

- Export a plain object for synchronous loading. A JavaScript ES module that uses top-level `await` needs `await logachu.fromConfig()`.
- Node.js 18 needs `typescript` installed at runtime for synchronous ES module or TS config loading. Node.js 24 can load TypeScript with erasable types directly. Other syntax may need `npm install typescript`.
- Start from a trusted directory. JS and TS configuration files execute code. Using the logger inside its own configuration can trigger recursive initialization.

See [all configuration fields](../reference/options.md).
