import type { LogachuConfig, LogLevel } from '../types';

export const JSON_CONFIG = 'logachu.config.json';
export const CANDIDATES = [
  'logachu.config.js',
  'logachu.config.ts',
  JSON_CONFIG,
];

export const DEFAULT_CONFIG: Required<
  Pick<LogachuConfig, 'level' | 'transports'>
> = {
  level: 'info',
  transports: [{ type: 'console' }],
} as const;

export const LEVEL_ORDER: Record<LogLevel, number> = {
  trace: 0,
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  fatal: 50,
  silent: Infinity,
} as const;
