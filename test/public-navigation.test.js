import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("the public site exposes mobile shortcuts and restorable routes", async () => {
  const [app, css] = await Promise.all([
    readFile(path.join(appDir, "public", "app.js"), "utf8"),
    readFile(path.join(appDir, "public", "styles.css"), "utf8")
  ]);

  assert.match(app, /class="mobile-map-nav"/);
  assert.match(app, /快速进入工作区/);
  assert.match(css, /\.mobile-map-nav/);
  assert.match(app, /function routeFromLocation/);
  assert.match(app, /window\.history\[mode/);
  assert.match(app, /window\.addEventListener\("popstate"/);
});

test("the full name ritual runs once per destination in a browser session", async () => {
  const app = await readFile(path.join(appDir, "public", "app.js"), "utf8");

  assert.match(app, /new-notebook-visited-destinations/);
  assert.match(app, /sessionStorage\.setItem/);
  assert.match(app, /!visitedDestinations\.has\(view\)/);
  assert.match(app, /rememberDestination\(view\)/);
});
