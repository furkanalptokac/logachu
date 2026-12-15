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
  function visit(value: unknown): unknown {
    if (typeof value === 'function') return;
    if (!value || typeof value !== 'object') return value;
    if (types.isDate(value)) return Date.prototype.toJSON.call(value);
    if (ancestors.has(value)) return '[Circular]';
    ancestors.add(value);
    try {
      if (Array.isArray(value)) return Array.from(value, visit);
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
      for (const key of keys)
        result[key] = redact?.has(key.toLowerCase())
          ? '[REDACTED]'
          : visit((value as Record<string, unknown>)[key]);
      return result;
    } finally {
      ancestors.delete(value);
    }
  }
  const fields = (meta ? visit(meta) : Object.create(null)) as Record<
    string,
    unknown
  >;
  if (error) fields.error = redact?.has('error') ? '[REDACTED]' : visit(error);
  return fields;
}
