import { types } from 'node:util';
import type { Meta, LogachuConfig } from '../../types';

export function redactions(option: LogachuConfig['redact']) {
  if (!option) return;
  const keys = new Set([
    'password',
    'secret',
    'token',
    'authorization',
    'cookie',
    'set-cookie',
    'apikey',
    'api_key',
    'x-api-key',
    'accesstoken',
    'access_token',
    'refreshtoken',
    'refresh_token',
  ]);
  if (option !== true) for (const key of option) keys.add(key.toLowerCase());
  return keys;
}

export function metadata(
  meta: Meta | Error,
  error?: Error,
  redact?: Set<string>
) {
  if (!meta && !error) return;
  if (types.isNativeError(meta)) meta = { error: meta };
  const ancestors = new Set<object>();
  // Bound expansion of deeply nested or repeatedly shared objects.
  let remaining = 10000;
  function read(value: object, key: string) {
    if (redact?.has(key.toLowerCase())) return '[REDACTED]';
    try {
      return visit((value as Record<string, unknown>)[key]);
    } catch {
      return '[Unserializable]';
    }
  }
  function visit(value: unknown): unknown {
    if (typeof value === 'bigint') return String(value);
    if (typeof value === 'function') return;
    if (!value || typeof value !== 'object') return value;
    if (types.isDate(value))
      return new Date(Date.prototype.getTime.call(value)).toJSON();
    if (ancestors.size >= 32) return '[Truncated]';
    if (ancestors.has(value)) return '[Circular]';
    ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        const items: unknown[] = [];
        for (let i = 0; i < value.length; i++) {
          if (--remaining < 0) {
            items.push('[Truncated]');
            break;
          }
          items.push(read(value, String(i)));
        }
        return items;
      }
      const result: Record<string, unknown> = Object.create(null);
      const keys = types.isNativeError(value)
        ? new Set([
            'name',
            'message',
            'stack',
            'code',
            'cause',
            ...Object.keys(value),
          ])
        : Object.keys(value);
      for (const key of keys) {
        if (--remaining < 0) {
          result[key] = '[Truncated]';
          break;
        }
        result[key] = read(value, key);
      }
      return result;
    } finally {
      ancestors.delete(value);
    }
  }
  try {
    const fields = (meta ? visit(meta) : Object.create(null)) as Record<
      string,
      unknown
    >;
    if (error) fields.error = read({ error }, 'error');
    return fields;
  } catch {
    return { metadata: '[Unserializable]' } as Record<string, unknown>;
  }
}
