import { version } from '../../package.json';
import { metadata, redactions } from './utils/metadata';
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
  #bindings?: Meta;
  #redact?: Set<string>;
  #outputs: {
    json: boolean;
    level?: LogLevel;
    writer?: FileWriter;
    colorize?: boolean;
  }[];

  private constructor(cfg: ResolvedConfig | Logachu, bindings?: Meta) {
    this.level = cfg.level;
    if (cfg instanceof Logachu) {
      this.#outputs = cfg.#outputs;
      this.#redact = cfg.#redact;
      this.#bindings = {
        ...cfg.#bindings,
        ...metadata(bindings, undefined, this.#redact),
      };
      return;
    }
    this.#redact = redactions(cfg.redact);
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

  child(bindings: Record<string, unknown>): Logachu {
    return new Logachu(this, bindings);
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

  trace(message: string, meta?: Meta): void {
    this.#log('trace', message, meta);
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

  error(message: string | Error, meta?: Meta | Error): void {
    this.#log('error', message, meta);
  }

  fatal(message: string | Error, meta?: Meta | Error): void {
    this.#log('fatal', message, meta);
  }

  #log(
    level: Exclude<LogLevel, 'silent'>,
    input: string | Error,
    meta?: Meta | Error
  ): void {
    if (this.level === 'silent') return;
    let timestamp, text, json, fields;
    let message = '';
    for (const output of this.#outputs) {
      if (LEVEL_ORDER[level] < LEVEL_ORDER[output.level ?? this.level])
        continue;
      if (!timestamp) {
        timestamp = new Date().toISOString();
        const error = typeof input === 'string' ? undefined : input;
        fields = metadata(meta, error, this.#redact);
        if (this.#bindings)
          fields = fields ? { ...this.#bindings, ...fields } : this.#bindings;
        const detail = (fields?.error as { message?: unknown })?.message;
        message =
          typeof input === 'string'
            ? input
            : typeof detail === 'string'
              ? detail
              : 'Error';
      }
      const payload = output.json
        ? (json ??= formatJson(timestamp, level, message, fields))
        : (text ??= formatText(timestamp, level, message, fields));
      if (output.writer) output.writer.write(payload);
      else writeConsole(level, payload, !output.json && output.colorize);
    }
  }
}
