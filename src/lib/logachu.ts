import { version } from '../../package.json';
import { FileWriter } from './utils/file-writer';
import type { LogachuConfig, LogLevel, Meta } from '../types';
import {
  loadConfig as load,
  localConfig,
  type LoadOptions,
  type ResolvedConfig,
} from './utils/loader';
import { LEVEL_ORDER } from '../constants';
import { formatText, writeConsole } from './utils';

export class Logachu {
  level: LogLevel;
  #outputs: { level?: LogLevel; writer?: FileWriter; colorize?: boolean }[];

  private constructor(cfg: ResolvedConfig) {
    this.level = cfg.level;
    this.#outputs = cfg.transports.map((t) =>
      t.type === 'console'
        ? t
        : { level: t.level, writer: new FileWriter(t, cfg.name ?? 'logachu') }
    );
  }

  static create(options: LogachuConfig = {}): Logachu {
    return new Logachu(localConfig(options));
  }

  static async fromConfig(options?: LoadOptions): Promise<Logachu> {
    return new Logachu(await load(options));
  }

  async flush(): Promise<void> {
    const errors = await Promise.all(
      this.#outputs.map(({ writer }) => writer?.flush())
    );
    for (const error of errors) if (error) throw error;
  }

  static greet(): string {
    const msg = `Greetings, from Logachu v${version.trim()}`;
    console.log(msg);
    return msg;
  }

  debug(message: string, meta?: Meta): void {
    this.#log('debug', message, meta);
  }

  info(message: string, meta?: Meta): void {
    this.#log('info', message, meta);
  }

  warn(message: string, meta?: Meta): void {
    this.#log('warn', message, meta);
  }

  error(message: string, meta?: Meta): void {
    this.#log('error', message, meta);
  }

  #log(level: LogLevel, message: string, meta?: Meta): void {
    let payload: string | undefined;
    for (const output of this.#outputs) {
      if (LEVEL_ORDER[level] < LEVEL_ORDER[output.level ?? this.level])
        continue;
      payload ??= formatText(new Date().toISOString(), level, message, meta);
      if (output.writer) output.writer.write(payload);
      else writeConsole(level, payload, output.colorize);
    }
  }
}
