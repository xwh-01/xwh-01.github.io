import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("the tracked public-note source is complete and unique", async () => {
  const payload = JSON.parse(await readFile(path.join(appDir, "content", "public", "notes.json"), "utf8"));
  assert.equal(payload.schemaVersion, 1);
  assert.ok(payload.notes.length > 0);
  assert.equal(new Set(payload.notes.map((note) => note.id)).size, payload.notes.length);
  assert.equal(new Set(payload.notes.map((note) => note.slug)).size, payload.notes.length);
  for (const note of payload.notes) {
    assert.match(note.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(note.title);
    assert.ok(note.body.startsWith(`# ${note.title}\n`));
  }
});

test("the public shell keeps the approved ayakashi identity and runtime boundaries", async () => {
  const app = await readFile(path.join(appDir, "public", "app.js"), "utf8");
  const html = await readFile(path.join(appDir, "public", "index.html"), "utf8");
  const css = await readFile(path.join(appDir, "public", "styles.css"), "utf8");
  const siteContent = await readFile(path.join(appDir, "data", "site-content.json"), "utf8");
  assert.match(app, /听见名字的地方/);
  assert.match(siteContent, /New的笔记/);
  for (const label of ["问题解决站", "资源中心", "猫咪老师", "三篠", "丙", "小狐狸", "妖怪邮驿"]) {
    assert.match(app, new RegExp(label));
  }
  assert.match(app, /data-toggle-published/);
  assert.match(html, /og:image/);
  assert.match(html, /rel="preload"[^>]+natsume-map-background-mobile-v4\.avif/);
  assert.match(html, /lucide-subset\.min\.js/);
  assert.doesNotMatch(html, /vendor\/lucide\.min\.js/);
  for (const layer of [
    "map-background-layer",
    "map-landmark-layer",
    "map-character-layer",
    "map-atmosphere-layer",
    "rural-hotspots",
    "map-label-layer"
  ]) {
    assert.match(app, new RegExp(layer));
  }
  assert.match(app, /dataset\.activeLocation/);
  assert.match(app, /name-ritual/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(app, /SpongeBob|Underwater workspace map|bikini-map/);
  assert.ok(existsSync(path.join(appDir, "public", "assets", "ayakashi", "natsume.png")));
  assert.ok(!existsSync(path.join(appDir, "public", "assets", "workspace")));
});

test("the public map ships only compact browser-ready generated assets", async () => {
  const generatedDir = path.join(appDir, "public", "assets", "ayakashi", "generated");
  const names = await readdir(generatedDir);
  assert.deepEqual(names.sort(), [
    "hinoe-v4.webp",
    "little-fox-v4.webp",
    "misuzu-v4.webp",
    "natsume-landmarks-mobile-v4.webp",
    "natsume-landmarks-v4.webp",
    "natsume-map-background-mobile-v4.avif",
    "natsume-map-background-v4.avif",
    "nyanko-madara-v4.webp"
  ]);
  let totalBytes = 0;
  for (const name of names) {
    const bytes = await readFile(path.join(generatedDir, name));
    if (name.endsWith(".webp")) {
      assert.equal(bytes.subarray(0, 4).toString("ascii"), "RIFF", `${name} is not WebP`);
      assert.equal(bytes.subarray(8, 12).toString("ascii"), "WEBP", `${name} is not WebP`);
    } else {
      assert.equal(bytes.subarray(4, 8).toString("ascii"), "ftyp", `${name} is not AVIF`);
      assert.match(bytes.subarray(8, 32).toString("ascii"), /avif|avis/, `${name} is not AVIF`);
    }
    totalBytes += bytes.length;
  }
  assert.ok(totalBytes < 1.1 * 1024 * 1024, `optimized map assets total ${totalBytes} bytes`);
});
