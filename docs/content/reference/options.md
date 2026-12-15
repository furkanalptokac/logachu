# Config options

These fields work in configuration files and in `logachu(options)`. See [configuration](../guide/configuration.md) for merge behavior.

## LogachuConfig

| Field | Accepted values | Default |
| --- | --- | --- |
| `name` | Filename token value. Start with a letter or digit, followed by letters, digits, dots, underscores or hyphens. | `logachu` |
| `onError` | Function receiving the first [file error](../guide/shutdown.md#report-file-errors) per flush window | Process warning |
| `enabled` | Boolean. Set false to disable all destinations. See [environment settings](../guide/configuration.md#environment-variables). | `true` |
| `defaults` | Shared metadata object. Child and event fields take precedence. | No fields |
| `level` | `trace`, `debug`, `info`, `warn`, `error`, `fatal`, `silent` | `info` |
| `format` | `text` or `json` | `text` |
| `redact` | Boolean or array of additional [sensitive keys](../guide/metadata.md#redaction) | `false` |
| `transports` | Non-empty array of console or file transports | One console transport |

`name` controls filename expansion. To add a service name to records, set `defaults: { service: 'billing' }` or use a [child logger](../guide/children.md).

## TransportConfig

| Field | Applies to | Meaning |
| --- | --- | --- |
| `type` | Both | Required. Either `console` or `file` |
| `level` | Both | Override the logger threshold, except when the logger is silent |
| `format` | Both | Override the logger format |
| `colorize` | Console | Boolean, default false. Applies only to text |
| `path` | File | Defaults to `logs/logachu.log` or the directory `logs` with a filename template |
| `filename` | File | A [filename template](../guide/rotation.md#filename-templates) without directory separators |
| `rotation` | File | Optional non-empty object of rotation triggers |
| `retention` | File | Optional non-empty cleanup settings. Requires rotation |

## RotationConfig

Set one or more triggers. The earliest boundary wins.

| Field | Accepted values | Example |
| --- | --- | --- |
| `maxLines` | Positive integer record count | `1000` |
| `maxSize` | Positive integer bytes or an integer with `B`, `KB`, `MB` or `GB` using powers of 1024 | `'10MB'` |
| `interval` | `hourly` or `daily` in UTC | `'daily'` |

## RetentionConfig

| Field | Accepted values | Example |
| --- | --- | --- |
| `maxFiles` | Positive integer, including the active file | `30` |
| `maxAge` | Positive integer with `s`, `m`, `h` or `d` | `'7d'` |
| `compress` | Boolean. Gzip closed files, default false | `true` |

Without retention, files remain on disk. Review [cleanup behavior](../guide/rotation.md#limit-size-and-age) before enabling deletion.
