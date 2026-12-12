import type { LogachuConfig, LogLevel } from '../types';

export const CANDIDATES = ['logachu.config.js', 'logachu.config.ts'] as const;

export const DEFAULT_CONFIG: Required<LogachuConfig> = {
  level: 'info',
  transports: [{ type: 'console' }],
} as const;

export const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
} as const;
