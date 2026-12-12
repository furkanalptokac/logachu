import { version } from '../../package.json';
import { appendFile } from 'node:fs/promises';
import type { LogLevel, Meta } from '../types';
import { loadConfig as load, type ResolvedConfig } from './utils/loader';
import { LEVEL_ORDER } from '../constants';
import { ensureDirFor, formatText, writeConsole } from './utils';

export class Logachu {
  private cfg: ResolvedConfig;

  private constructor(cfg: ResolvedConfig) {
    this.cfg = cfg;
  }

  static async fromConfig(): Promise<Logachu> {
    const cfg = await load();
    return new Logachu(cfg);
  }

  static async loadConfig(): Promise<ResolvedConfig> {
    return load();
  }

  static greet(): string {
    const msg = `Greetings, from Logachu v${version.trim()}`;
    console.log(msg);
    return msg;
  }

  get level(): LogLevel {
    return this.cfg.level;
  }

  set level(lvl: LogLevel) {
    this.cfg.level = lvl;
  }

  debug(message: string, meta?: Meta): void {
    this._log('debug', message, meta);
  }

  info(message: string, meta?: Meta): void {
    this._log('info', message, meta);
  }

  warn(message: string, meta?: Meta): void {
    this._log('warn', message, meta);
  }

  error(message: string, meta?: Meta): void {
    this._log('error', message, meta);
  }

  private _log(level: LogLevel, message: string, meta?: Meta): void {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[this.cfg.level]) return;
    const time = new Date().toISOString();
    const payload = formatText(time, level, message, meta);

    for (const t of this.cfg.transports) {
      if (t.type === 'console') {
        writeConsole(level, payload);
      } else if (t.type === 'file') {
        void ensureDirFor(t.path)
          .then(() => appendFile(t.path, payload + '\n'))
          .catch(() => {
            // swallow write errors to avoid crashing apps
          });
      }
    }
  }
}
