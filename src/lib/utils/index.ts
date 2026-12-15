import type { LogLevel } from '../../types';

const colors = { debug: 36, info: 32, warn: 33, error: 31 };
export const writeConsole = (
  level: LogLevel,
  text: string,
  colorize = false
) => {
  if (colorize) text = `\x1b[${colors[level]}m${text}\x1b[0m`;
  if (level === 'warn') console.warn(text);
  else if (level === 'error') console.error(text);
  else console.log(text);
};

export const formatText = (
  time: string,
  level: LogLevel,
  message: string,
  meta?: Record<string, unknown>
): string => {
  const text = `[${time}] ${level.toUpperCase()}: ${message}`;
  return meta && Object.keys(meta).length
    ? text + ' ' + JSON.stringify(meta)
    : text;
};

export function formatJson(
  timestamp: string,
  level: LogLevel,
  message: string,
  meta?: Record<string, unknown>
) {
  // Keep the timestamp first for rotation, even for numeric metadata keys.
  const header = JSON.stringify({ timestamp, level, message });
  if (!meta) return header;
  const fields = JSON.stringify({
    ...meta,
    timestamp: undefined,
    level: undefined,
    message: undefined,
    toJSON: undefined,
  });
  return fields === '{}' ? header : header.slice(0, -1) + ',' + fields.slice(1);
}
