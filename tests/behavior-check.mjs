/*
 * Copyright (C) 2026 leather-handbag
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 */

import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");

function extractFunction(name) {
  const start = app.indexOf(`function ${name}(`);
  assert(start >= 0, `Missing function ${name}`);
  const brace = app.indexOf("{", start);
  let depth = 0;
  for (let i = brace; i < app.length; i++) {
    if (app[i] === "{") depth++;
    if (app[i] === "}" && --depth === 0) return app.slice(start, i + 1);
  }
  throw new Error(`Unclosed function ${name}`);
}

const normalizeStressOutput = Function(`return (${extractFunction("normalizeStressOutput")})`)();
assert.equal(normalizeStressOutput("1 2  \r\n3\t\r\n"), "1 2\n3");
assert.equal(normalizeStressOutput("answer\n\n"), "answer");
assert.notEqual(normalizeStressOutput("1  2"), normalizeStressOutput("1 2"), "Internal whitespace remains significant");

const guardedRoute = /page = "account"; replaceRoute\(page\)/g;
assert.equal([...app.matchAll(guardedRoute)].length, 2, "Both auth and admin guards must synchronize the URL");
assert.match(app, /location\.hash\.replace\(\/\^#\\\/\?\//, "Routes accept both #page and #/page hashes");

console.log("Behavior checks passed: route synchronization and stress output matching.");
