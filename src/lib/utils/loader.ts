import { createRequire } from 'node:module';
import { compileFunction } from 'node:vm';
import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type {
  LogachuConfig,
  ConsoleTransportConfig,
  LogLevel,
  LogFormat,
} from '../../types';
import { fileOptions, type FileOptions } from './file-options';
import { CANDIDATES, DEFAULT_CONFIG, LEVEL_ORDER } from '../../constants';

export interface LoadOptions {
  cwd?: string;
}

type Settings = Omit<LogachuConfig, 'transports'> & { level: LogLevel };
export type ResolvedConfig = Settings & {
  transports: (ConsoleTransportConfig | FileOptions)[];
  configPath?: string;
};

let loading = false;
let cached: { cwd: string; config: ResolvedConfig } | undefined;

function discover(cwd: string) {
  for (const name of CANDIDATES) {
    const file = resolve(cwd, name);
    if (statSync(file, { throwIfNoEntry: false })) return file;
  }
}

function readConfig(file?: string): ResolvedConfig {
  if (!file) return normalize({});
  if (file.endsWith('.json')) {
    const source = readFileSync(file, 'utf8');
    let raw: unknown;
    try {
      raw = JSON.parse(source);
    } catch {
      throw new Error(`Invalid JSON in ${file}`);
    }
    return normalize(raw, file);
  }

  const load = createRequire(file);
  let mod;
  if (
    file.endsWith('.ts') &&
    !('typescript' in process.features && process.features.typescript)
  ) {
    mod = transpile(file, load);
  } else {
    try {
      mod = load(file);
    } catch (error) {
      // Never retry a config that ran and failed inside one of its imports.
      const { code, message, stack } = error as NodeJS.ErrnoException;
      const esm =
        code === 'ERR_REQUIRE_ESM' && message.includes('ES Module ' + file);
      const syntax =
        stack?.startsWith(file + ':') &&
        /Cannot use import statement|Unexpected token 'export'/.test(message);
      if (!esm && !syntax && code !== 'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX')
        throw error;
      mod = transpile(file, load);
    }
  }
  return normalize(
    mod && Object.prototype.hasOwnProperty.call(mod, 'default')
      ? mod.default
      : mod,
    file
  );
}

// Older Node versions cannot require ESM or strip TypeScript syntax.
// Resolve imports relative to the application's config, not to Logachu.
function transpile(file: string, load: NodeRequire) {
  let ts: typeof import('typescript');
  try {
    ts = load('typescript');
  } catch {
    throw new Error(
      `Install typescript to load ${file} synchronously on this Node version`
    );
  }
  const { outputText, diagnostics } = ts.transpileModule(
    readFileSync(file, 'utf8'),
    {
      fileName: file,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
        allowJs: true,
      },
    }
  );
  if (diagnostics?.length) throw new Error(`Invalid configuration in ${file}`);
  const mod = { exports: {} };
  compileFunction(
    outputText,
    ['exports', 'require', 'module', '__filename', '__dirname'],
    { filename: file }
  )(mod.exports, load, mod, file, dirname(file));
  return mod.exports;
}

export function localConfig(options: LogachuConfig): ResolvedConfig {
  const cwd = process.cwd();
  if (cached?.cwd !== cwd) {
    if (loading) throw new Error('Recursive Logachu configuration');
    loading = true;
    try {
      cached = { cwd, config: readConfig(discover(cwd)) };
    } finally {
      loading = false;
    }
  }
  return resolveSettings(cached.config, options);
}

export async function loadConfig({
  cwd = process.cwd(),
}: LoadOptions = {}): Promise<ResolvedConfig> {
  const file = discover(cwd);
  const config = file?.endsWith('.js')
    ? normalize((await import(pathToFileURL(file).href)).default, file)
    : readConfig(file);
  return resolveSettings(config, {});
}

// Cache file discovery only. Each new logger reads its own environment snapshot.
function resolveSettings(config: ResolvedConfig, options: LogachuConfig) {
  const { LOGACHU_LEVEL, LOGACHU_FORMAT, LOGACHU_ENABLED } = process.env;
  const enabled =
    LOGACHU_ENABLED === 'true'
      ? true
      : LOGACHU_ENABLED === 'false'
        ? false
        : LOGACHU_ENABLED;
  const {
    level = LOGACHU_LEVEL,
    format = LOGACHU_FORMAT,
    enabled: active = enabled,
  } = options;
  return normalize(
    { ...options, level, format, enabled: active },
    config.configPath,
    config
  );
}

function normalize(
  raw: unknown,
  configPath?: string,
  defaults: Settings &
    Required<Pick<LogachuConfig, 'transports'>> = DEFAULT_CONFIG
): ResolvedConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || 'then' in raw) {
    throw new Error('Expected a configuration object');
  }
  const {
    enabled = defaults.enabled,
    onError = defaults.onError,
    name = defaults.name,
    defaults: fields = defaults.defaults,
    format = defaults.format,
    redact = defaults.redact,
    level = defaults.level,
    transports = defaults.transports,
  } = raw as LogachuConfig;
  if (
    name !== undefined &&
    (typeof name !== 'string' || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(name))
  )
    throw new Error('Invalid name');
  function checkFormat(value?: LogFormat) {
    if (value !== undefined && value !== 'text' && value !== 'json')
      throw new Error('Invalid format');
  }
  if (enabled !== undefined && typeof enabled !== 'boolean')
    throw new Error('Invalid enabled');
  if (onError !== undefined && typeof onError !== 'function')
    throw new Error('Invalid onError');
  checkFormat(format);
  if (
    fields !== undefined &&
    (!fields || typeof fields !== 'object' || Array.isArray(fields))
  )
    throw new Error('Invalid defaults');
  if (
    redact !== undefined &&
    typeof redact !== 'boolean' &&
    (!Array.isArray(redact) ||
      !redact.every((k) => typeof k === 'string' && k.trim()))
  )
    throw new Error('Invalid redact');
  const valid = (value: LogLevel) =>
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(LEVEL_ORDER, value);
  if (!valid(level)) {
    throw new Error(`Invalid level: ${level}`);
  }
  if (!Array.isArray(transports) || !transports.length) {
    throw new Error('At least one transport must be configured');
  }
  const baseDir = configPath ? dirname(configPath) : process.cwd();
  return {
    name,
    defaults: fields,
    enabled,
    onError,
    format,
    redact: Array.isArray(redact) ? [...redact] : redact,
    level,
    configPath,
    transports: transports.map((t) => {
      checkFormat(t?.format);
      if (t?.level !== undefined && !valid(t.level))
        throw new Error('Invalid transport level');
      if (t?.type === 'console') {
        if (t.colorize !== undefined && typeof t.colorize !== 'boolean')
          throw new Error('Invalid colorize');
        return { ...t };
      }
      if (t?.type !== 'file') throw new Error('Unknown transport type');
      return fileOptions(t, baseDir);
    }),
  };
}
