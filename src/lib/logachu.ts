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
import { formatJson, formatText, writeConsole } from './utils';

export class Logachu {
  level: LogLevel;
  #outputs: {
    json: boolean;
    level?: LogLevel;
    writer?: FileWriter;
    colorize?: boolean;
  }[];

  private constructor(cfg: ResolvedConfig) {
    this.level = cfg.level;
    this.#outputs = cfg.transports.map((t) => ({
      json: (t.format ?? cfg.format) === 'json',
      level: t.level,
      ...(t.type === 'console'
        ? { colorize: t.colorize }
        : { writer: new FileWriter(t, cfg.name ?? 'logachu') }),
    }));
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
    let timestamp, text, json;
    for (const output of this.#outputs) {
      if (LEVEL_ORDER[level] < LEVEL_ORDER[output.level ?? this.level])
        continue;
      timestamp ??= new Date().toISOString();
      const payload = output.json
        ? (json ??= formatJson(timestamp, level, message, meta))
        : (text ??= formatText(timestamp, level, message, meta));
      if (output.writer) output.writer.write(payload);
      else writeConsole(level, payload, !output.json && output.colorize);
    }
  }
}
