/**
 * Lightweight frontend logger.
 * Suppresses debug/info logs in production builds while keeping warnings and errors visible.
 */

const isProd = Boolean(import.meta.env?.PROD);

export const logger = {
  debug: (...args: unknown[]): void => {
    if (!isProd) {
      console.debug(...args);
    }
  },
  info: (...args: unknown[]): void => {
    if (!isProd) {
      console.info(...args);
    }
  },
  warn: (...args: unknown[]): void => {
    console.warn(...args);
  },
  error: (...args: unknown[]): void => {
    console.error(...args);
  },
};

export default logger;
