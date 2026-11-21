import type { Plugin, PluginContext } from "@dsh-plugins/core";

/** Example helper - replace with real plugin logic. */
export function greet(name: string): string {
  return `Hello, ${name}!`;
}

export const plugin: Plugin = {
  name: "@dsh-plugins/example-plugin",
  version: "0.1.0",

  activate(ctx: PluginContext) {
    ctx.log.info(`activated from ${ctx.pluginDir}`);
  },

  deactivate() {
    // Release timers, sockets and subscriptions here.
  },
};

export default plugin;
