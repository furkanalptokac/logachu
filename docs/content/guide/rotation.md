# File rotation and retention

By default, a file transport appends to `./logs/logachu.log`. Logachu creates missing parent directories. Rotation splits the stream into files. Retention controls what happens to closed files.

## Write 1,000 records per file

Save this as `logachu.config.json`.

```json
{
  "name": "orders",
  "transports": [
    {
      "type": "file",
      "path": "./logs",
      "filename": "{name}-logs-{index}.log",
      "rotation": { "maxLines": 1000 }
    }
  ]
}
```

Run this script in a fresh directory containing the config.

```js
import { logger } from 'logachu';

for (let id = 1; id <= 2001; id++) {
  logger.info('Order accepted', { id });
}
await logger.flush();
```

| Records | File | Lines |
| --- | --- | --- |
| 1–1,000 | `logs/orders-logs-1.log` | 1,000 |
| 1,001–2,000 | `logs/orders-logs-2.log` | 1,000 |
| 2,001 | `logs/orders-logs-3.log` | 1 |

Logachu opens the next file when the next record arrives. It escapes embedded line breaks in rotating files. After a restart, it resumes the highest numbered file in the current period, counting existing lines once if needed.

## Limit size and age

```js
import logachu from 'logachu';

const log = logachu({
  name: 'billing',
  transports: [{
    type: 'file',
    path: './logs',
    filename: '{name}-{date}-{index}.log',
    rotation: { maxSize: '10MB', interval: 'daily' },
    retention: { maxFiles: 30, maxAge: '7d', compress: true },
  }],
});

log.info('Job completed');
await log.flush();
```

The first limit reached wins. A record after midnight UTC starts a new date series even if yesterday's file has room. A single oversized record gets its own file. Size includes the UTF-8 newline.

- `maxFiles` counts the active file and compressed archives. Thirty files can cover less than thirty days.
- `maxAge` uses the last modification time of closed files. Cleanup happens during writes. An idle application may retain expired files.
- `compress: true` writes gzip archives for closed files. If compression fails, the original file stays in place.

## Filename templates

With `filename`, `path` points to a directory. Without a template, `path` points to a complete file such as `./logs/app.log`. Rotation adds missing date, hour or index tokens as needed before the extension.

| Token | Value |
| --- | --- |
| `{name}` | Configured name, default `logachu` |
| `{pid}` | Current process ID |
| `{date}` | UTC date in YYYY-MM-DD form. Starts a daily series. |
| `{hour}` | UTC hour from 00 to 23. Requires hourly rotation. |
| `{index}` | Sequence number starting at 1 |

:::danger[Protect unrelated files]
Give each series a unique prefix like `billing-`. Retention can delete existing files and archives that match the template, including those from earlier runs. Keep an alphanumeric prefix before variable date, hour or index tokens.
:::

## Multiple processes

Use a single writer per file series. Add `{pid}` to the filename for separate worker processes. Each process maintains its own retention history. Arrange external cleanup for files left behind by exited processes. See the [worker recipe](../examples.md#multiple-workers).
