# Logachu

Yet another logger with simple, optional config.

Configuration discovery (project root):

- `logachu.config.js`
- `logachu.config.ts` (requires `typescript` at runtime)

Example (logachu.config.js):

```js
export default {
  level: 'info',
  transports: [
    { type: 'console' },
    // If omitted, path defaults to ./logs/logachu.log
    { type: 'file' },
  ],
};
```

If no config file is present, Logachu uses safe defaults: `level: 'info'` and a single `console` transport (no files written).

Usage:

```ts
import Logachu, { loadConfig } from 'logachu';

// auto-loads config from project root
const logger = await Logachu.fromConfig();

logger.info('Server started', { port: 3000 });
logger.error('Boom', { code: 'E_FAIL' });

// or load config separately
const cfg = await loadConfig();
```
