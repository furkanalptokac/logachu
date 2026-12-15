# Shutdown and write failures

File writes are asynchronous. Log methods return immediately after queuing data. If your program exits explicitly, pending writes may be lost.

## Choose a completion method

| Behavior | `flush()` | `shutdown()` (v0.2.0) |
| --- | --- | --- |
| Wait for pending file writes and rotation | Yes | Yes |
| Wait for buffered console writes | No | Yes |
| Accept more logs afterward | Yes | No |
| Scope | Logger family | Logger family |

Neither method calls `fsync`. Independent loggers have separate queues. Await each independent logger before the process exits.

## Bound a large import

Each file transport accepts **4 MiB** of pending UTF-8 data, including writes in progress. New records exceeding that limit are dropped for that destination. Batch size should reflect your largest records.

```js
import logachu from 'logachu';

const log = logachu({ transports: [{ type: 'file', path: 'import.log' }] });
try {
  for (let id = 1; id <= 10000; id++) {
    log.info('Imported', { id });
    if (id % 1000 === 0) await log.flush();
  }
  await log.shutdown();
} catch (error) {
  console.error('Some import records could not be saved', error);
  process.exitCode = 1;
}
```

By default, the first overflow or write failure emits a process warning. The next `flush()` or `shutdown()` rejects. Failed writes are not retried. Report failures through a separate destination such as stderr.

## Report file errors

Supply `onError` inline or in a JavaScript or TypeScript configuration file. JSON cannot contain functions.

```js
import logachu from 'logachu';

const log = logachu({
  transports: [{ type: 'file', path: 'worker.log' }],
  onError(error) {
    console.error('Log write failed', error);
  },
});

log.info('Job started');
await log.flush();
```

The callback replaces the default warning for the first failure on each file transport until the next flush. Queue overflow, file writes and rotation failures use the same callback. The original error still rejects `flush()` or `shutdown()`. Use a separate reporting channel. If the callback throws or returns a rejected promise, Logachu warns about the original error. Logging never waits for the callback's promise.

## Finish a server shutdown

1. Handle the termination signal in your application. Logachu installs no global listeners.
2. Stop accepting new requests and wait for outstanding work.
3. Write any final log entry. Await `shutdown()` on the root logger.
4. Handle rejection, set `process.exitCode` if needed and allow Node to exit naturally.

Repeated calls share a promise, including a failed result. Once shutdown starts, the entire logger family ignores further messages. See the [HTTP example](../examples.md#http-api).
