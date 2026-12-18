import { config } from './config.js';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
const COLORS = {
  debug: '\x1b[90m',
  info: '\x1b[36m',
  warn: '\x1b[33m',
  error: '\x1b[31m',
  reset: '\x1b[0m',
  dim: '\x1b[2m',
};

const threshold = LEVELS[config.logLevel] ?? LEVELS.info;
const useColor = process.stdout.isTTY;

function ts() {
  return new Date().toISOString();
}

function fmt(level, scope, message, meta) {
  const color = useColor ? COLORS[level] || '' : '';
  const reset = useColor ? COLORS.reset : '';
  const dim = useColor ? COLORS.dim : '';
  const prefix = `${dim}${ts()}${reset} ${color}${level.toUpperCase().padEnd(5)}${reset} ${dim}[${scope}]${reset}`;
  let line = `${prefix} ${message}`;
  if (meta !== undefined) {
    try {
      line += ` ${typeof meta === 'string' ? meta : JSON.stringify(meta)}`;
    } catch {
      line += ' [unserializable meta]';
    }
  }
  return line;
}

export function createLogger(scope = 'app') {
  const emit = (level, message, meta) => {
    if (LEVELS[level] < threshold) return;
    const line = fmt(level, scope, message, meta);
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
  };

  return {
    debug: (m, meta) => emit('debug', m, meta),
    info: (m, meta) => emit('info', m, meta),
    warn: (m, meta) => emit('warn', m, meta),
    error: (m, meta) => emit('error', m, meta),
    child: (childScope) => createLogger(`${scope}:${childScope}`),
  };
}

export const logger = createLogger('nexts-era');
