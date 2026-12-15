# Examples

Each recipe is a standalone ES module for v0.2.0. Save it as `app.mjs` in a directory with Logachu installed and no local configuration file. Run `node app.mjs`.

## CLI

Send diagnostic output to stderr so a shell pipeline can read the result from stdout.

```js
import logachu from 'logachu';

const log = logachu({ level: 'warn' });
const values = process.argv.slice(2).map(Number);
const valid = values.filter(Number.isFinite);

if (values.length !== valid.length) {
  log.warn('Skipped invalid numbers', { count: values.length - valid.length });
}

console.log(valid.reduce((sum, n) => sum + n, 0));
await log.shutdown();
```

Run `node app.mjs 5 invalid 7`. The sum is `12`. The warning goes to stderr.

## HTTP API

Create a request logger once and reuse it across the handler. This example binds to localhost. The server owns the port and the termination handler.

```js
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import logachu from 'logachu';

const log = logachu({ format: 'json', redact: true });

const server = createServer((req, res) => {
  const requestId = randomUUID();
  const request = log.child({ requestId, method: req.method });
  const start = performance.now();

  request.info('Request received');
  res.once('finish', () => {
    request.info('Response sent', {
      status: res.statusCode,
      durationMs: Math.round(performance.now() - start),
    });
  });

  res.setHeader('X-Request-ID', requestId);
  res.end('OK');
});

server.listen(3000, '127.0.0.1');

function stop() {
  server.close(async () => {
    log.info('Server stopped');
    try {
      await log.shutdown();
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    }
  });
}

process.once('SIGTERM', stop);
process.once('SIGINT', stop);
```

Open `http://127.0.0.1:3000/` and compare the two JSON records. Both carry the same request ID. Press Ctrl+C to stop the server. Avoid logging raw URLs, cookies and request bodies.

## Multiple workers

Use one file series per Node.js process and a child logger per task. This example writes to `logs/jobs-<pid>-1.log`.

```js
import logachu from 'logachu';

const log = logachu({
  name: 'jobs',
  format: 'json',
  transports: [{
    type: 'file',
    path: './logs',
    filename: '{name}-{pid}-{index}.log',
    rotation: { maxLines: 1000 },
    retention: { maxFiles: 5, compress: true },
  }],
});

for (let id = 1; id <= 501; id++) {
  const task = log.child({ jobId: id });
  task.info('Started');
  task.info('Finished');
}

await log.shutdown();
```

With a fresh series, expect 1,000 records in a gzip archive and two in the active file. Process IDs separate processes only. Worker threads in a single process share a PID and need distinct prefixes or a single writer.
