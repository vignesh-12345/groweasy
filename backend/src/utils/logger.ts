/* eslint-disable no-console */

type Level = 'info' | 'warn' | 'error' | 'debug';

function line(level: Level, message: string, meta?: Record<string, unknown>): string {
  const ts = new Date().toISOString();
  const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
  return `[${ts}] [${level.toUpperCase()}] ${message}${metaStr}`;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    console.log(line('info', message, meta));
  },
  warn(message: string, meta?: Record<string, unknown>) {
    console.warn(line('warn', message, meta));
  },
  error(message: string, meta?: Record<string, unknown>) {
    console.error(line('error', message, meta));
  },
  debug(message: string, meta?: Record<string, unknown>) {
    if (process.env.DEBUG) console.log(line('debug', message, meta));
  },
};
