# Troubleshooting

## No debug messages

Check `logger.level` and the level on each transport. The default minimum is `info`. A destination with an explicit threshold keeps that threshold when you change the logger level. `silent` on the logger mutes every destination.

## Config changes have no effect

Run this from your application directory to identify the selected file.

```sh
node -e "require('logachu').loadConfig().then(c => console.log(process.cwd(), c.configPath))"
```

An undefined path means defaults were used. Check [file priority](configuration.md#file-discovery), then restart the process. A service manager may use a different working directory than your terminal.

## TypeScript config fails to load

Run `node --version`. Older runtimes may require `typescript` as an installed runtime dependency. If your deployment omits development dependencies, install it with `npm install typescript` or use a JSON file. For top-level `await` in JavaScript, use [`fromConfig()`](configuration.md#another-directory).

## JSON output or child methods are missing

Run `npm ls logachu` from the consuming project. JSON, `child()`, `shutdown()`, `trace()` and `fatal()` require v0.2.0. See [upgrading](../reference/upgrade.md).

## File output is empty

Verify that the transport accepts the message level. Check the resolved path and parent directory permissions. Await `logger.flush()` and inspect any rejection. A `filename` template changes the meaning of `path` to a directory.

## Queue full warning

Logachu drops a record when adding it would exceed the 4 MiB file queue. Reduce metadata size or [flush between batches](shutdown.md#bound-a-large-import). A failed flush reports the failure. It cannot recover dropped records.

## Logs disappear after the first request

Check whether a handler calls `shutdown()` on a child. It closes shared outputs for the entire family. Call it once at application shutdown.

## Rotated files collide

Check for multiple writers targeting the same series. Reuse one logger with `child()` within a process. Assign [distinct filenames](rotation.md#multiple-processes) across workers.
