# JSON file benchmark

From the project root, run the following in a clean shell with no `LOGACHU_*` overrides or local config.

```sh
yarn build:logachu
yarn --cwd bench install --frozen-lockfile
yarn --cwd bench compare
```

Each sample uses a new process and writes 25,000 numbered JSON records to one local file, including a UTC timestamp, severity, message, service and ID. Timing includes draining the writer. Initialization and verification are outside the timer. Each file is parsed to check count, order and metadata. Three rounds rotate the execution order. The table reports the median of each metric.

Peak RSS includes module loading. Maximum event loop delay includes the synchronous burst. Output field names, severity representation, byte counts and buffering differ by library. This measures one burst on this machine. It does not predict sustained HTTP throughput, crash durability or performance with rotation enabled.
