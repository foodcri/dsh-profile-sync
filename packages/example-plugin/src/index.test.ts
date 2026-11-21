import assert from "node:assert/strict";
import { test } from "node:test";

import { greet, plugin } from "./index.js";

test("greet formats the name", () => {
  assert.equal(greet("world"), "Hello, world!");
});

test("plugin exposes metadata", () => {
  assert.equal(plugin.name, "@dsh-plugins/example-plugin");
  assert.equal(plugin.version, "0.1.0");
});

test("activate and deactivate run without throwing", async () => {
  const lines: string[] = [];
  const ctx = {
    pluginDir: "/tmp/example-plugin",
    log: {
      info: (m: string) => lines.push(m),
      warn: () => {},
      error: () => {},
    },
  };

  await plugin.activate(ctx);
  await plugin.deactivate();

  assert.equal(lines.length, 1);
  assert.match(lines[0] ?? "", /activated from \/tmp\/example-plugin/);
});
