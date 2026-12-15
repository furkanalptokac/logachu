# Child loggers

Available in **v0.2.0**. Use `child()` to attach fields to a group of records. Each call returns a logger with the same outputs, queue and rotation state.

## Set common fields

Set `defaults` once to add the same fields to every log from an instance and its children.

```js
import logachu from 'logachu';
import { hostname } from 'node:os';

const log = logachu({
  defaults: { service: 'billing', environment: 'production', host: hostname() },
  redact: true,
});
log.info('Worker ready');
```

Logachu snapshots and redacts defaults at initialization. Inline defaults replace the config file's entire defaults object. Child and event fields can override individual keys.

## Attach a request ID

```js
import logachu from 'logachu';

const log = logachu({ format: 'json' });
const billing = log.child({ service: 'billing', region: 'east' });
const request = billing.child({ requestId: 'req-42' });

request.info('Invoice created', { invoiceId: 9 });
request.info('Retry scheduled', { region: 'west' });
billing.info('Queue empty');
await log.shutdown();
```

| Message | service | region | requestId |
| --- | --- | --- | --- |
| Invoice created | billing | east | req-42 |
| Retry scheduled | billing | west | req-42 |
| Queue empty | billing | east | – |

Fields on a call override fields on the child, then on the parent. Merging is shallow. A nested object replaces the entire value under its key.

## Lifetime and isolation

A child snapshots the supplied fields and its parent's current minimum level. Changing the parent level later leaves the child level unchanged. Pass the child to the functions handling the request. Request IDs do not propagate automatically.

:::warning[Shared shutdown]
`flush()` waits for pending file writes across the family. `shutdown()` stops the entire family. Call it once when the application stops. Calling it after every HTTP request would silence subsequent requests.
:::

For separate output files, use [independent loggers](../reference/api.md#independent-loggers) and give each a distinct file path.
