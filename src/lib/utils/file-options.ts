import { basename, dirname, extname, resolve } from 'node:path';
import type { FileTransportConfig } from '../../types';

export type FileOptions = FileTransportConfig & { path: string };

function positive(value: number, key: string) {
  if (!Number.isSafeInteger(value) || value < 1)
    throw new Error(`Invalid ${key}`);
  return value;
}

function units(value: string, factors: Record<string, number>, key: string) {
  const match = typeof value === 'string' && /^(\d+)([a-zA-Z]+)$/.exec(value);
  if (!match) throw new Error(`Invalid ${key}`);
  return positive(Number(match[1]) * factors[match[2]], key);
}

export function limits({ rotation, retention }: FileTransportConfig) {
  const size = rotation?.maxSize;
  const age = retention?.maxAge;
  return {
    lines:
      rotation?.maxLines === undefined
        ? Infinity
        : positive(rotation.maxLines, 'maxLines'),
    bytes:
      size === undefined
        ? Infinity
        : typeof size === 'number'
          ? positive(size, 'maxSize')
          : units(
              size,
              { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 },
              'maxSize'
            ),
    files:
      retention?.maxFiles === undefined
        ? Infinity
        : positive(retention.maxFiles, 'maxFiles'),
    age:
      age === undefined
        ? Infinity
        : units(age, { s: 1000, m: 60000, h: 3600000, d: 86400000 }, 'maxAge'),
  };
}

export function fileOptions(
  input: FileTransportConfig,
  base: string
): FileOptions {
  const { filename, rotation, retention } = input;
  const { path = filename === undefined ? 'logs/logachu.log' : 'logs' } = input;
  if (typeof path !== 'string' || !path || path.includes('\0'))
    throw new Error('Invalid file path');
  if (
    filename !== undefined &&
    (typeof filename !== 'string' ||
      !filename ||
      /[\\/\0]/.test(filename) ||
      filename === '.' ||
      filename === '..')
  )
    throw new Error('Invalid filename');
  for (const [key, option, keys] of [
    ['rotation', rotation, ['maxLines', 'maxSize', 'interval']],
    ['retention', retention, ['maxFiles', 'maxAge', 'compress']],
  ] as const) {
    if (
      option !== undefined &&
      (!option ||
        typeof option !== 'object' ||
        !Object.keys(option).length ||
        Object.keys(option).some(
          (k) => !(keys as readonly string[]).includes(k)
        ))
    )
      throw new Error(`Invalid ${key}`);
  }
  if (
    rotation?.interval !== undefined &&
    !['daily', 'hourly'].includes(rotation.interval)
  )
    throw new Error('Invalid interval');
  if (retention && !rotation) throw new Error('Retention requires rotation');
  if (
    retention?.compress !== undefined &&
    typeof retention.compress !== 'boolean'
  )
    throw new Error('Invalid compress');
  limits(input);
  const file: FileOptions = { ...input, path: resolve(base, path) };
  if (rotation) file.rotation = { ...rotation };
  if (retention) file.retention = { ...retention };
  if (filename !== undefined || rotation) template(file, 'logachu');
  return file;
}

export function template(file: FileOptions, name: string) {
  const dir = file.filename ? file.path : dirname(file.path);
  let pattern = (file.filename ?? basename(file.path))
    .replace(/\{name\}/g, name)
    .replace(/\{pid\}/g, String(process.pid));
  const interval = file.rotation?.interval;
  const extra = [];
  if (interval && !pattern.includes('{date}')) extra.push('{date}');
  if (interval === 'hourly' && !pattern.includes('{hour}'))
    extra.push('{hour}');
  if (file.rotation && !pattern.includes('{index}')) extra.push('{index}');
  if (extra.length) {
    const ext = extname(pattern);
    pattern =
      pattern.slice(0, pattern.length - ext.length) +
      '-' +
      extra.join('-') +
      ext;
  }
  const tokens = pattern.match(/\{(date|hour|index)\}/g) ?? [];
  if (
    /[{}]/.test(pattern.replace(/\{(date|hour|index)\}/g, '')) ||
    new Set(tokens).size !== tokens.length ||
    (!file.rotation && tokens.length) ||
    (pattern.includes('{hour}') && interval !== 'hourly') ||
    (file.retention && !/[a-zA-Z0-9]/.test(pattern.split('{')[0]))
  )
    throw new Error('Invalid filename template');
  return { dir, pattern };
}
