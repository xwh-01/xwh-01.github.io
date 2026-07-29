import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function pngMeta(file) {
  const bytes = await readFile(file);
  assert.equal(bytes.subarray(1, 4).toString("ascii"), "PNG");
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes[25]
  };
}

test("the template bundles seven residents and every configured workflow keeps one", async () => {
  const workspace = JSON.parse(await readFile(path.join(appDir, "data", "workspace.json"), "utf8"));
  const bundled = (await readdir(path.join(appDir, "public", "assets", "workspace", "residents"))).filter((name) => name.endsWith(".png"));
  assert.equal(bundled.length, 7);
  const residents = workspace.workflows.map((workflow) => workflow.residentAsset);
  if (workspace.workflows.length <= 7) assert.equal(new Set(residents).size, workspace.workflows.length);
  for (const resident of residents) {
    assert.ok(resident.startsWith("/assets/workspace/residents/"));
    assert.ok(existsSync(path.join(appDir, "public", resident)));
  }
});

test("the personal notebook shell keeps its approved ayakashi identity and local-only destinations", async () => {
  const app = await readFile(path.join(appDir, "public", "app.js"), "utf8");
  const html = await readFile(path.join(appDir, "public", "index.html"), "utf8");
  const css = await readFile(path.join(appDir, "public", "styles.css"), "utf8");
  const siteContent = await readFile(path.join(appDir, "data", "site-content.json"), "utf8");
  assert.match(app, /听见名字的地方/);
  assert.match(siteContent, /New的笔记/);
  assert.match(app, /问题解决站/);
  assert.match(app, /资源中心/);
  assert.match(app, /data-toggle-published/);
  assert.match(html, /og:image/);
  assert.ok(existsSync(path.join(appDir, "public", "og.png")));
  assert.ok(existsSync(path.join(appDir, "data", "site-content.json")));
  assert.match(app, /猫咪老师/);
  assert.match(app, /三篠/);
  assert.match(app, /丙/);
  assert.match(app, /小狐狸/);
  assert.match(app, /妖怪邮驿/);
  assert.match(html, /rel="preload"[^>]+natsume-map-background-mobile-v4\.webp/);
  assert.match(html, /lucide-subset\.min\.js/);
  assert.doesNotMatch(html, /vendor\/lucide\.min\.js/);
  assert.match(app, /generated\/natsume-map-background-v4\.webp/);
  assert.match(app, /generated\/natsume-landmarks-v4\.webp/);
  assert.match(app, /generated\/nyanko-madara-v4\.webp/);
  assert.match(app, /generated\/misuzu-v4\.webp/);
  assert.match(app, /generated\/hinoe-v4\.webp/);
  assert.match(app, /generated\/little-fox-v4\.webp/);
  assert.match(app, /class="map-world"/);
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
  assert.match(app, /class="map-character"/);
  assert.match(app, /map-character-presentation/);
  assert.match(app, /dataset\.activeLocation/);
  assert.match(app, /name-ritual/);
  assert.match(html, /data-ritual-name/);
  assert.match(app, /\/api\/notebook\/attachments/);
  assert.match(css, /overflow-x:\s*auto/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /map-world\[data-active-location="notebook"\]/);
  assert.match(css, /map-world\[data-active-location="projects"\]/);
  assert.match(css, /map-world\[data-active-location="collections"\]/);
  assert.match(css, /map-world\[data-active-location="helpers"\]/);
  assert.doesNotMatch(app, /SpongeBob|Underwater workspace map|bikini-map/);
  for (const asset of ["nyanko.png", "natsume.png"]) {
    assert.ok(existsSync(path.join(appDir, "public", "assets", "ayakashi", asset)));
  }
  for (const asset of ["misuzu.png", "hinoe.png", "little-fox.png"]) {
    assert.ok(existsSync(path.join(appDir, "archive", "legacy-public-assets", "ayakashi", asset)));
  }
});

test("the generated map and all four scene characters are production PNG assets", async () => {
  const generatedDir = path.join(appDir, "public", "assets", "ayakashi", "generated");
  const expected = {
    "natsume-map-background-v4.png": { width: 1672, height: 941, alpha: false },
    "natsume-landmarks-v4.png": { width: 1672, height: 941, alpha: true },
    "nyanko-madara-v4.png": { width: 1536, height: 1024, alpha: true },
    "misuzu-v4.png": { width: 1536, height: 1024, alpha: true },
    "hinoe-v4.png": { width: 932, height: 1688, alpha: true },
    "little-fox-v4.png": { width: 1022, height: 1539, alpha: true }
  };

  for (const [name, contract] of Object.entries(expected)) {
    const file = path.join(generatedDir, name);
    assert.ok(existsSync(file), `${name} is missing`);
    const meta = await pngMeta(file);
    assert.equal(meta.width, contract.width, `${name} width changed`);
    assert.equal(meta.height, contract.height, `${name} height changed`);
    assert.equal([4, 6].includes(meta.colorType), contract.alpha, `${name} alpha contract changed`);
  }
});

test("the public map uses compact WebP delivery assets", async () => {
  const generatedDir = path.join(appDir, "public", "assets", "ayakashi", "generated");
  const names = [
    "natsume-map-background-v4.webp",
    "natsume-landmarks-v4.webp",
    "natsume-map-background-mobile-v4.webp",
    "natsume-landmarks-mobile-v4.webp",
    "nyanko-madara-v4.webp",
    "misuzu-v4.webp",
    "hinoe-v4.webp",
    "little-fox-v4.webp"
  ];
  let totalBytes = 0;

  for (const name of names) {
    const bytes = await readFile(path.join(generatedDir, name));
    assert.equal(bytes.subarray(0, 4).toString("ascii"), "RIFF", `${name} is not WebP`);
    assert.equal(bytes.subarray(8, 12).toString("ascii"), "WEBP", `${name} is not WebP`);
    totalBytes += bytes.length;
  }

  assert.ok(totalBytes < 1.5 * 1024 * 1024, `optimized map assets total ${totalBytes} bytes`);
});
