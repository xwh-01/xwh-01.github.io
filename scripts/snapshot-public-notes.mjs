#!/usr/bin/env node

import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preparePublicMarkdown } from "../lib/public-assets.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const notebookDir = path.join(root, "notebook");
const outputDir = path.join(root, "content", "public");
const outputFile = path.join(outputDir, "notes.json");
const stagingDir = path.join(root, ".public-content-building");
const backupDir = path.join(root, ".public-content-backup");
const allowEmpty = process.argv.includes("--allow-empty");

const [index, previous] = await Promise.all([
  readFile(path.join(notebookDir, "index.json"), "utf8").then(JSON.parse),
  readFile(outputFile, "utf8").then(JSON.parse).catch(() => ({ schemaVersion: 1, notes: [] }))
]);
const previousSlugs = new Map((previous.notes || []).map((note) => [note.id, note.slug]));
const published = (index.notes || []).filter((note) => note.published && !note.archived);
if (!published.length && previous.notes?.length && !allowEmpty) {
  throw new Error(
    "Refusing to replace a non-empty public snapshot with zero notes. " +
    "Use --allow-empty only when removing every public note is intentional."
  );
}

const attachmentNames = new Set();
const notes = await Promise.all(published.map(async (note) => {
  const source = await readFile(path.join(notebookDir, note.domain, `${note.id}.md`), "utf8");
  const prepared = preparePublicMarkdown(source);
  prepared.attachments.forEach((fileName) => attachmentNames.add(fileName));
  return {
    id: note.id,
    slug: previousSlugs.get(note.id) || `note-${note.id}`,
    title: note.title,
    domain: note.domain,
    tags: Array.isArray(note.tags) ? note.tags : [],
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    body: prepared.body
  };
}));

await rm(stagingDir, { recursive: true, force: true });
await rm(backupDir, { recursive: true, force: true });
try {
  await mkdir(path.join(stagingDir, "media"), { recursive: true });
  await Promise.all([
    writeFile(path.join(stagingDir, "notes.json"), `${JSON.stringify({ schemaVersion: 1, notes }, null, 2)}\n`, "utf8"),
    ...[...attachmentNames].map((fileName) =>
      copyFile(path.join(notebookDir, "attachments", fileName), path.join(stagingDir, "media", fileName))
    )
  ]);

  const hadPreviousSnapshot = existsSync(outputDir);
  if (hadPreviousSnapshot) await rename(outputDir, backupDir);
  try {
    await rename(stagingDir, outputDir);
  } catch (error) {
    if (hadPreviousSnapshot) await rename(backupDir, outputDir);
    throw error;
  }
  await rm(backupDir, { recursive: true, force: true });
} catch (error) {
  await rm(stagingDir, { recursive: true, force: true });
  throw error;
}

console.log(`Public snapshot updated with ${notes.length} note(s) and ${attachmentNames.size} media file(s).`);
