# Errors and redaction

In **v0.2.0**, you can hand an Error to `error()` or `fatal()` and mask sensitive fields across all outputs.

## Redaction

```js
import logachu from 'logachu';

const log = logachu({ format: 'json', redact: ['email'] });
log.info('Signed in', {
  user: { id: 42, email: 'demo@example.com' },
  headers: { Authorization: 'example' },
});
```

```json
{"timestamp":"2026-12-15T09:30:00.000Z","level":"info","message":"Signed in","user":{"id":42,"email":"[REDACTED]"},"headers":{"Authorization":"[REDACTED]"}}
```

Redaction defaults to off. Set `redact: true` for the built-in list. A string array adds keys to that list. Matching uses exact field names, ignores case and applies at every depth, including objects inside arrays and errors. To match `user.email`, configure `email`.

Built-in keys include `password`, `secret`, `token`, `authorization`, `cookie`, `set-cookie`, `apiKey`, `api_key`, `x-api-key`, `accessToken`, `access_token`, `refreshToken` and `refresh_token`.

:::warning[Free text]
Redaction does not scan the contents of strings. Keep credentials out of log messages, URLs, exception messages and stack traces. Log selected fields instead of whole HTTP requests.
:::

## Preserve error details

```js
import { logger } from 'logachu';

const cause = new Error('Input missing');
const error = new Error('Import failed', { cause });

logger.error(error, { batch: 12 });
logger.error('Retry failed', error);
logger.fatal('Import stopped', { error, attempts: 3 });
```

The first call uses the error message as the event message. The second supplies its own message. Both put error details under `error`. Nested errors also retain the name, message, stack, code, cause chain and enumerable custom fields.

## Serialization limits

| Input | Recorded value |
| --- | --- |
| BigInt | Decimal string |
| Valid Date | ISO string |
| Circular reference | `[Circular]` |
| Unreadable value, such as a throwing getter | `[Unserializable]` |
| Branch beyond 32 levels or 10,000 fields and array items | `[Truncated]` |

The traversal budget applies to each metadata object passed to Logachu. Reusing one object in independent branches does not count as a cycle. Custom `toJSON` methods are skipped. Review enumerable fields on class instances that normally rely on `toJSON` to hide private data.
