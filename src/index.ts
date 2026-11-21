/**
 * Plugin entry point.
 *
 * Everything the plugin exposes to the host goes through this module.
 * Replace the stub below with your real implementation.
 */

/** Minimal host context passed in by the runtime. Extend as needed. */
export interface PluginContext {
  /** Absolute path of the directory the plugin lives in. */
  readonly pluginDir: string;
  /** Structured logger provided by the host. */
  readonly log: {
    info(message: string, ...args: unknown[]): void;
    warn(message: string, ...args: unknown[]): void;
    error(message: string, ...args: unknown[]): void;
  };
}

export interface Plugin {
  readonly name: string;
  readonly version: string;
  /** Called once when the plugin is loaded. */
  activate(ctx: PluginContext): void | Promise<void>;
  /** Called once when the plugin is unloaded. */
  deactivate(): void | Promise<void>;
}

/** Example helper - replace with real plugin logic. */
export function greet(name: string): string {
  return `Hello, ${name}!`;
}

export const plugin: Plugin = {
  name: "dsh-plugin",
  version: "0.1.0",

  activate(ctx) {
    ctx.log.info(`[dsh-plugin] activated from ${ctx.pluginDir}`);
  },

  deactivate() {
    // Release timers, sockets and subscriptions here.
  },
};

export default plugin;
