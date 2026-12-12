import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import type { LogLevel } from '../../types';

const ensuredDirs = new Set<string>();

export const writeConsole = (level: LogLevel, text: string) => {
  switch (level) {
    case 'debug':
    case 'info':
      console.log(text);
      break;
    case 'warn':
      console.warn(text);
      break;
    case 'error':
      console.error(text);
      break;
  }
};

export const formatText = (
  time: string,
  level: LogLevel,
  message: string,
  meta?: Record<string, unknown>
): string => {
  const parts = [`[${time}]`, level.toUpperCase() + ':', message];
  if (meta && Object.keys(meta).length > 0) parts.push(JSON.stringify(meta));
  return parts.join(' ');
};

export const ensureDirFor = async (filePath: string): Promise<void> => {
  const dir = path.dirname(filePath);
  if (ensuredDirs.has(dir)) return;
  await mkdir(dir, { recursive: true });
  ensuredDirs.add(dir);
};
