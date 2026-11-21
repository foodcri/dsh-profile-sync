import assert from "node:assert/strict";
import { test } from "node:test";

import { createConsoleLogger } from "./index.js";

test("createConsoleLogger returns the full logger surface", () => {
  const logger = createConsoleLogger("test");
  assert.equal(typeof logger.info, "function");
  assert.equal(typeof logger.warn, "function");
  assert.equal(typeof logger.error, "function");
});
