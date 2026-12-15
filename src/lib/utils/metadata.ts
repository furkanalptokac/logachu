import { types } from 'node:util';
import type { Meta } from '../../types';

export function metadata(meta: Meta | Error, error?: Error) {
  if (!meta && !error) return;
  if (types.isNativeError(meta)) meta = { error: meta };
  const ancestors = new Set<object>();
  function visit(value: unknown): unknown {
    if (!value || typeof value !== 'object' || types.isDate(value))
      return value;
    if (ancestors.has(value)) return '[Circular]';
    ancestors.add(value);
    try {
      if (Array.isArray(value)) return value.map(visit);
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
        result[key] = visit((value as Record<string, unknown>)[key]);
      return result;
    } finally {
      ancestors.delete(value);
    }
  }
  return visit(error ? { ...meta, error } : meta) as Record<string, unknown>;
}
