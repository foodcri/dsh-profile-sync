/**
 * Shared contracts for every plugin in this monorepo.
 *
 * Keep this package dependency-free: plugins import it, so anything added
 * here becomes part of every plugin's surface.
 */

/** Minimal host context passed in by the runtime. Extend as needed. */
export interface PluginContext {
  /** Absolute path of the directory the plugin lives in. */
  readonly pluginDir: string;
  /** Structured logger provided by the host. */
  readonly log: PluginLogger;
}

export interface PluginLogger {
  info(message: string, ...args: unknown[]): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
}

/** Contract every plugin implements. */
export interface Plugin {
  /** Package name, e.g. `@dsh-plugins/example-plugin`. */
  readonly name: string;
  /** Semver version. */
  readonly version: string;
  /** Called once when the plugin is loaded. */
  activate(ctx: PluginContext): void | Promise<void>;
  /** Called once when the plugin is unloaded. */
  deactivate(): void | Promise<void>;
}

/** Build a console-backed logger, useful in tests and local runs. */
export function createConsoleLogger(prefix: string): PluginLogger {
  const tag = `[${prefix}]`;
  return {
    info: (message, ...args) => console.log(tag, message, ...args),
    warn: (message, ...args) => console.warn(tag, message, ...args),
    error: (message, ...args) => console.error(tag, message, ...args),
  };
}
