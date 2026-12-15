# Upgrading to 0.2

Check which version is installed in your application.

```sh
npm ls logachu
npm view logachu version
```

The first command shows the local version. The second shows the npm registry's latest version. When v0.2.0 is available, use `npm install logachu@0.2.0` to pin the release. Check [npm](https://www.npmjs.com/package/logachu) and [GitHub releases](https://github.com/furkanalptokac/logachu/releases) for available versions.

## Feature availability

| Feature | v0.1.0 | v0.2.0 |
| --- | --- | --- |
| Shared logger, automatic config, console and files | Yes | Yes |
| Rotation, gzip, retention and `flush()` | Yes | Yes |
| JSON output and field redaction | – | Yes |
| Error causes, BigInt and cycle handling | – | Yes |
| Child loggers | – | Yes |
| `trace`, `fatal` and `silent` | – | Yes |
| Default metadata, lazy fields and `isLevelEnabled()` | – | Yes |
| Environment overrides and `onError` | – | Yes |
| `shutdown()` | – | Yes |

## Migration checklist

1. Check the deployment environment for [`LOGACHU_*` variables](../guide/configuration.md#environment-variables) that can override existing file settings. Keep the existing logger import. The default remains text at level `info`.
2. Review classes with custom `toJSON` methods. Version 0.2 walks enumerable fields directly and may expose properties that those methods hid.
3. Check error messages and stacks for secrets. Enable [redaction](../guide/metadata.md) explicitly.
4. If switching to JSON, use a fresh file path so a log collector does not receive mixed formats.
5. Keep intermediate `flush()` calls. At final shutdown, [drain the logger family](../guide/shutdown.md) once.
