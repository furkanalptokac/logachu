---
slug: /
---

# Getting started

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

Logachu is a Node.js logger that writes to the console, files, or both. You can start logging without a configuration file.

## Install

Requires Node.js 18 or later.

<Tabs>
<TabItem value="npm" label="npm">

```sh
npm install logachu
```

</TabItem>
<TabItem value="Yarn" label="Yarn">

```sh
yarn add logachu
```

</TabItem>
<TabItem value="pnpm" label="pnpm">

```sh
pnpm add logachu
```

</TabItem>
</Tabs>

## Basic usage

Save either example in an empty project directory. Both module systems share the same logger. TypeScript declarations ship with the package.

<Tabs>
<TabItem value="ES modules" label="ES modules">

```js title="app.mjs"
import { logger } from 'logachu';

logger.info('Import complete', { rows: 240 });
```

</TabItem>
<TabItem value="CommonJS" label="CommonJS">

```js title="app.cjs"
const { logger } = require('logachu');

logger.info('Import complete', { rows: 240 });
```

</TabItem>
</Tabs>

Run `node app.mjs` or `node app.cjs`. Your UTC timestamp will differ.

```text
[2026-12-15T09:30:00.000Z] INFO: Import complete {"rows":240}
```

The default level is `info`. To see debug messages, set `logger.level = 'debug'` before logging.

## Write to a file

The next example uses [v0.2.0](../reference/upgrade.md). Run `npm ls logachu` to check your installed version.

Save the following as `logachu.config.json` and run the same script from that directory. Logachu loads the file on first use.

```json
{
  "format": "json",
  "transports": [
    { "type": "console", "format": "text" },
    { "type": "file", "path": "./logs/import.log" }
  ]
}
```

The terminal still shows text. Open `logs/import.log` for the same event as a single JSON line.

```json
{"timestamp":"2026-12-15T09:30:00.000Z","level":"info","message":"Import complete","rows":240}
```

For a CLI, finish with [`await logger.shutdown()`](shutdown.md) to detect write errors before exiting.

## Choose a logger

| Goal | Use |
| --- | --- |
| Reuse the same outputs in several modules | [Shared logger](../reference/api.md#shared-logger) |
| Add a service or request ID to each record | [Child logger](children.md) |
| Write a report to its own destination | [Independent logger](../reference/api.md#independent-loggers) |
| Read a config in another directory | [Asynchronous loading](configuration.md#another-directory) |

Try a complete [CLI, HTTP server or worker example](../examples.md).
