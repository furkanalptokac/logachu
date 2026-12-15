import { version } from '../../package.json';
import { metadata, redactions } from './utils/metadata';
import { FileWriter } from './utils/file-writer';
import type { LogachuConfig, LogLevel, Meta, LogMeta } from '../types';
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
  #lifecycle: { closing?: Promise<void> } = {};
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
      this.#lifecycle = cfg.#lifecycle;
      this.#outputs = cfg.#outputs;
      this.#redact = cfg.#redact;
      this.#bindings = {
        ...cfg.#bindings,
        ...metadata(bindings, undefined, this.#redact),
      };
      return;
    }
    this.#redact = redactions(cfg.redact);
    this.#bindings = metadata(cfg.defaults, undefined, this.#redact);
    this.#outputs =
      cfg.enabled === false
        ? []
        : cfg.transports.map((t) => ({
            json: (t.format ?? cfg.format) === 'json',
            level: t.level,
            ...(t.type === 'console'
              ? { colorize: t.colorize }
              : {
                  writer: new FileWriter(t, cfg.name ?? 'logachu', cfg.onError),
                }),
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

  flush(): Promise<void> {
    return this.#lifecycle.closing ?? this.#drain(false);
  }

  shutdown(): Promise<void> {
    return (this.#lifecycle.closing ??= this.#drain(true));
  }

  async #drain(closing: boolean) {
    const pending: Promise<Error | undefined>[] = [];
    let consoleUsed = false;
    for (const { writer } of this.#outputs) {
      if (writer) pending.push(writer.flush());
      else consoleUsed = true;
    }
    // Enqueue a write barrier without closing streams owned by the application.
    if (closing && consoleUsed) {
      for (const stream of [process.stdout, process.stderr]) {
        if (stream.writable && stream.writableLength)
          pending.push(
            new Promise((resolve) =>
              stream.write('', (err) => resolve(err ?? undefined))
            )
          );
      }
    }
    const errors = await Promise.all(pending);
    for (const error of errors) if (error) throw error;
  }

  static greet(): string {
    const msg = `Greetings, from Logachu v${version.trim()}`;
    console.log(msg);
    return msg;
  }

  isLevelEnabled(level: LogLevel): boolean {
    return (
      !this.#lifecycle.closing &&
      this.level !== 'silent' &&
      level !== 'silent' &&
      this.#outputs.some(
        (output) =>
          LEVEL_ORDER[level] >= LEVEL_ORDER[output.level ?? this.level]
      )
    );
  }

  trace(message: string, meta?: LogMeta): void {
    this.#log('trace', message, meta);
  }

  debug(message: string, meta?: LogMeta): void {
    this.#log('debug', message, meta);
  }

  info(message: string, meta?: LogMeta): void {
    this.#log('info', message, meta);
  }

  warn(message: string, meta?: LogMeta): void {
    this.#log('warn', message, meta);
  }

  error(message: string | Error, meta?: LogMeta | Error): void {
    this.#log('error', message, meta);
  }

  fatal(message: string | Error, meta?: LogMeta | Error): void {
    this.#log('fatal', message, meta);
  }

  #log(
    level: Exclude<LogLevel, 'silent'>,
    input: string | Error,
    meta?: LogMeta | Error
  ): void {
    if (this.#lifecycle.closing || this.level === 'silent') return;
    let timestamp, text, json, fields;
    let message = '';
    for (const output of this.#outputs) {
      if (LEVEL_ORDER[level] < LEVEL_ORDER[output.level ?? this.level])
        continue;
      if (!timestamp) {
        timestamp = new Date().toISOString();
        const error = typeof input === 'string' ? undefined : input;
        if (typeof meta === 'function') {
          try {
            meta = meta();
          } catch {
            meta = { metadata: '[Unserializable]' };
          }
        }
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
