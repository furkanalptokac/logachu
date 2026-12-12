export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type Meta = Record<string, unknown> | undefined;

export interface ConsoleTransportConfig {
  type: 'console';
}

export interface FileTransportConfig {
  type: 'file';
  path?: string;
}

export type TransportConfig = ConsoleTransportConfig | FileTransportConfig;

export interface LogachuConfig {
  level?: LogLevel;
  transports?: TransportConfig[];
}
