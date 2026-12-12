import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type {
  LogachuConfig,
  ConsoleTransportConfig,
  FileTransportConfig,
  LogLevel,
} from '../../types';
import { CANDIDATES, DEFAULT_CONFIG } from '../../constants';

export interface LoadOptions {
  cwd?: string;
}

export async function findConfigPath(
  options: LoadOptions = {}
): Promise<string | undefined> {
  const cwd = options.cwd ?? process.cwd();
  for (const name of CANDIDATES) {
    const p = path.resolve(cwd, name);
    if (existsSync(p)) return p;
  }
  return undefined;
}

export type ResolvedConfig = {
  level: LogLevel;
  transports: (ConsoleTransportConfig | Required<FileTransportConfig>)[];
  configPath?: string;
};

export async function loadConfig(
  options: LoadOptions = {}
): Promise<ResolvedConfig> {
  const configPath = await findConfigPath(options);
  if (!configPath) return normalize({});

  const ext = path.extname(configPath).toLowerCase();
  let raw: unknown;

  if (ext === '.js') {
    const mod = await import(pathToFileURL(configPath).href);
    raw = getDefaultExport(mod);
  } else if (ext === '.ts') {
    // Transpile TS config on the fly using 'typescript' if available
    const { default: ts } = await import('typescript').catch(() => {
      throw new Error(
        "Install 'typescript' to use a TypeScript configuration."
      );
    });
    const source = await readFile(configPath, 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2019,
        esModuleInterop: true,
      },
      fileName: path.basename(configPath),
    });
    const dataUrl =
      'data:text/javascript;base64,' +
      Buffer.from(outputText).toString('base64');
    const mod = await import(dataUrl);
    raw = getDefaultExport(mod);
  } else {
    throw new Error(`Unsupported config extension: ${ext}`);
  }

  return normalize(raw, configPath);
}

function normalize(raw: unknown, configPath?: string): ResolvedConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Expected a configuration object');
  }
  const {
    level = DEFAULT_CONFIG.level,
    transports = DEFAULT_CONFIG.transports,
  } = raw as LogachuConfig;
  if (!['debug', 'info', 'warn', 'error'].includes(level)) {
    throw new Error(`Invalid level: ${level}`);
  }
  if (!Array.isArray(transports) || !transports.length) {
    throw new Error('At least one transport must be configured');
  }
  const baseDir = configPath ? path.dirname(configPath) : process.cwd();
  return {
    level,
    configPath,
    transports: transports.map((t) => {
      if (t?.type === 'console') return { type: 'console' };
      if (t?.type !== 'file') throw new Error('Unknown transport type');
      const file = t.path ?? 'logs/logachu.log';
      if (typeof file !== 'string' || !file)
        throw new Error('Invalid file path');
      return { type: 'file', path: path.resolve(baseDir, file) };
    }),
  };
}

function getDefaultExport(mod: unknown): unknown {
  if (mod && typeof mod === 'object' && 'default' in mod) {
    return (mod as { default: unknown }).default;
  }
  return mod;
}
