export type LogLevel =
  | 'trace'
  | 'debug'
  | 'info'
  | 'warn'
  | 'error'
  | 'fatal'
  | 'silent';

export type LogFormat = 'text' | 'json';

export type Meta = Record<string, unknown> | undefined;

export type LogMeta = Meta | (() => Meta);

export interface ConsoleTransportConfig {
  type: 'console';
  level?: LogLevel;
  format?: LogFormat;
  colorize?: boolean;
}

export interface RotationConfig {
  maxLines?: number;
  maxSize?: number | `${number}${'B' | 'KB' | 'MB' | 'GB'}`;
  interval?: 'daily' | 'hourly';
}

export interface RetentionConfig {
  maxFiles?: number;
  maxAge?: `${number}${'s' | 'm' | 'h' | 'd'}`;
  compress?: boolean;
}

export interface FileTransportConfig {
  type: 'file';
  level?: LogLevel;
  format?: LogFormat;
  path?: string;
  filename?: string;
  rotation?: RotationConfig;
  retention?: RetentionConfig;
}

export type TransportConfig = ConsoleTransportConfig | FileTransportConfig;

export interface LogachuConfig {
  name?: string;
  defaults?: Meta;
  enabled?: boolean;
  onError?: (error: Error) => void;
  redact?: boolean | readonly string[];
  level?: LogLevel;
  format?: LogFormat;
  transports?: TransportConfig[];
}
