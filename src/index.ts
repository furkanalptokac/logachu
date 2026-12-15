import type { LogachuConfig } from './types';
import { loadConfig } from './lib/utils/loader';
import { Logachu } from './lib/logachu';

export * from './types';
export type { LoadOptions, ResolvedConfig } from './lib/utils/loader';

const logachu = Object.assign(Logachu.create, {
  fromConfig: Logachu.fromConfig,
  loadConfig,
  greet: Logachu.greet,
});

type logachu = Logachu;
export { logachu as default, logachu, loadConfig, type Logachu };

export function defineConfig<T extends LogachuConfig>(config: T): T {
  return config;
}

let shared: Logachu | undefined;
function current() {
  return (shared ??= logachu());
}

export const logger: Pick<Logachu, keyof Logachu> = {
  get level() {
    return current().level;
  },
  set level(value) {
    current().level = value;
  },
  isLevelEnabled(level) {
    return current().isLevelEnabled(level);
  },
  trace(message, meta) {
    current().trace(message, meta);
  },
  debug(message, meta) {
    current().debug(message, meta);
  },
  info(message, meta) {
    current().info(message, meta);
  },
  warn(message, meta) {
    current().warn(message, meta);
  },
  error(message, meta) {
    current().error(message, meta);
  },
  fatal(message, meta) {
    current().fatal(message, meta);
  },
  child(bindings) {
    return current().child(bindings);
  },
  shutdown() {
    return current().shutdown();
  },
  flush() {
    return current().flush();
  },
};
