import { existsSync } from "node:fs";
import { cp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { publicMediaReferences } from "../lib/public-assets.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const publicContentDir = path.join(root, "content", "public");
const publicNotesFile = path.join(publicContentDir, "notes.json");
const publicMediaDir = path.join(publicContentDir, "media");
const distDir = path.join(root, "dist");
const stagingDir = path.join(root, ".dist-building");
const backupDir = path.join(root, ".dist-backup");
const clientDir = path.join(stagingDir, "client");
const serverDir = path.join(stagingDir, "server");

function excerptFrom(body) {
  return String(body || "")
    .replace(/^\s*#\s+.*(?:\r?\n|$)/, "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

const [site, publicNotes] = await Promise.all([
  readFile(path.join(root, "data", "site-content.json"), "utf8").then(JSON.parse),
  readFile(publicNotesFile, "utf8").then(JSON.parse)
]);
if (publicNotes.schemaVersion !== 1 || !Array.isArray(publicNotes.notes)) {
  throw new Error("content/public/notes.json has an unsupported schema.");
}
const ids = new Set();
const slugs = new Set();
const notes = publicNotes.notes.map((note) => {
  if (!note.id || !note.slug || !note.title || !note.body) {
    throw new Error("Every public note needs id, slug, title, and body.");
  }
  if (ids.has(note.id) || slugs.has(note.slug)) {
    throw new Error(`Duplicate public note id or slug: ${note.id}`);
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(note.slug)) {
    throw new Error(`Invalid public note slug: ${note.slug}`);
  }
  if (note.body.includes("/api/notebook/attachments/")) {
    throw new Error(`Public note ${note.id} still contains a private attachment URL.`);
  }
  for (const fileName of publicMediaReferences(note.body)) {
    if (!existsSync(path.join(publicMediaDir, fileName))) {
      throw new Error(`Public note ${note.id} references missing media: ${fileName}`);
    }
  }
  ids.add(note.id);
  slugs.add(note.slug);
  return { ...note, excerpt: excerptFrom(note.body) };
});

await rm(stagingDir, { recursive: true, force: true });
await rm(backupDir, { recursive: true, force: true });
try {
  await Promise.all([
    mkdir(clientDir, { recursive: true }),
    mkdir(serverDir, { recursive: true })
  ]);
  await cp(publicDir, clientDir, { recursive: true });
  if (existsSync(publicMediaDir)) {
    await cp(publicMediaDir, path.join(clientDir, "media"), { recursive: true });
  }
  await Promise.all([
    writeFile(path.join(clientDir, "site-data.json"), `${JSON.stringify({ ...site, notes }, null, 2)}\n`, "utf8"),
    cp(path.join(root, "hosting", "worker.js"), path.join(serverDir, "index.js"))
  ]);
  const hadPreviousBuild = existsSync(distDir);
  if (hadPreviousBuild) await rename(distDir, backupDir);
  try {
    await rename(stagingDir, distDir);
  } catch (error) {
    if (hadPreviousBuild) await rename(backupDir, distDir);
    throw error;
  }
  await rm(backupDir, { recursive: true, force: true });
} catch (error) {
  await rm(stagingDir, { recursive: true, force: true });
  throw error;
}

console.log(`Public site built with ${notes.length} published note(s).`);
