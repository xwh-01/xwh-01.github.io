import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const notebookDir = path.join(root, "notebook");
const distDir = path.join(root, "dist");
const clientDir = path.join(distDir, "client");
const serverDir = path.join(distDir, "server");

function excerptFrom(body) {
  return String(body || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

await rm(distDir, { recursive: true, force: true });
await Promise.all([mkdir(clientDir, { recursive: true }), mkdir(serverDir, { recursive: true })]);
await cp(publicDir, clientDir, { recursive: true });

const [site, index] = await Promise.all([
  readFile(path.join(root, "data", "site-content.json"), "utf8").then(JSON.parse),
  readFile(path.join(notebookDir, "index.json"), "utf8").then(JSON.parse)
]);
const published = (index.notes || []).filter((note) => note.published && !note.archived);
const notes = await Promise.all(published.map(async (note) => {
  const body = await readFile(path.join(notebookDir, note.domain, `${note.id}.md`), "utf8").catch(() => "");
  return { ...note, body, excerpt: excerptFrom(body) };
}));

await Promise.all([
  writeFile(path.join(clientDir, "site-data.json"), `${JSON.stringify({ ...site, notes }, null, 2)}\n`, "utf8"),
  cp(path.join(root, "hosting", "worker.js"), path.join(serverDir, "index.js"))
]);

console.log(`Public site built with ${notes.length} published note(s).`);
