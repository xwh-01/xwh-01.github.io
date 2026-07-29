import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export const NOTE_DOMAINS = [
  "inbox",
  "journal",
  "notes",
  "ideas",
  "projects",
  "memories",
  "ai"
];

const INDEX_VERSION = 2;
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const MIME_EXTENSIONS = new Map([
  ["image/png", ".png"],
  ["image/jpeg", ".jpg"],
  ["image/webp", ".webp"],
  ["image/gif", ".gif"]
]);

function cleanText(value, max = 200) {
  return String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanDomain(value) {
  return NOTE_DOMAINS.includes(value) ? value : "inbox";
}

function cleanTags(value) {
  const input = Array.isArray(value) ? value : String(value || "").split(/[,，]/);
  return [...new Set(input.map((tag) => cleanText(tag, 28)).filter(Boolean))].slice(0, 12);
}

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

function fileSafe(value) {
  const normalized = cleanText(value, 60)
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "note";
}

function within(child, parent) {
  const relative = path.relative(parent, child);
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative);
}

export function createNotebookStore(root) {
  const baseDir = path.resolve(root);
  const indexFile = path.join(baseDir, "index.json");
  const attachmentsDir = path.join(baseDir, "attachments");
  const exportsDir = path.join(baseDir, "exports");
  const archiveDir = path.join(baseDir, "archive");
  let mutationQueue = Promise.resolve();

  function notePath(note) {
    const folder = note.archived ? "archive" : cleanDomain(note.domain);
    const file = path.resolve(baseDir, folder, `${note.id}.md`);
    if (!within(file, baseDir)) throw new Error("Invalid note path");
    return file;
  }

  async function ensure() {
    await Promise.all([
      ...NOTE_DOMAINS.map((domain) => mkdir(path.join(baseDir, domain), { recursive: true })),
      mkdir(attachmentsDir, { recursive: true }),
      mkdir(exportsDir, { recursive: true }),
      mkdir(archiveDir, { recursive: true })
    ]);
    if (!existsSync(indexFile)) await writeIndex({ schemaVersion: INDEX_VERSION, notes: [] });
  }

  async function readIndex() {
    await ensure();
    try {
      const parsed = JSON.parse(await readFile(indexFile, "utf8"));
      return {
        schemaVersion: INDEX_VERSION,
        notes: Array.isArray(parsed.notes)
          ? parsed.notes.map((note) => ({ ...note, published: Boolean(note.published) }))
          : []
      };
    } catch {
      return { schemaVersion: INDEX_VERSION, notes: [] };
    }
  }

  async function writeIndex(index) {
    await mkdir(baseDir, { recursive: true });
    const temporary = `${indexFile}.${randomUUID()}.tmp`;
    await writeFile(temporary, `${JSON.stringify(index, null, 2)}\n`, "utf8");
    await rename(temporary, indexFile);
  }

  async function bodyFor(note) {
    try { return await readFile(notePath(note), "utf8"); }
    catch { return ""; }
  }

  async function hydrate(note, includeBody = false) {
    const body = await bodyFor(note);
    return {
      ...note,
      excerpt: excerptFrom(body),
      ...(includeBody ? { body } : {})
    };
  }

  function mutate(operation) {
    const next = mutationQueue.then(operation, operation);
    mutationQueue = next.catch(() => {});
    return next;
  }

  async function updateUnlocked(id, payload) {
    const index = await readIndex();
    const position = index.notes.findIndex((note) => note.id === id);
    if (position === -1) throw new Error("Note not found");
    const current = index.notes[position];
    const currentBody = await bodyFor(current);
    const updated = {
      ...current,
      title: payload.title === undefined ? current.title : cleanText(payload.title, 120) || "未命名手记",
      domain: payload.domain === undefined ? current.domain : cleanDomain(payload.domain),
      tags: payload.tags === undefined ? current.tags : cleanTags(payload.tags),
      favorite: payload.favorite === undefined ? current.favorite : Boolean(payload.favorite),
      published: payload.published === undefined ? Boolean(current.published) : Boolean(payload.published),
      archived: payload.archived === undefined ? current.archived : Boolean(payload.archived),
      updatedAt: new Date().toISOString()
    };
    const body = payload.body === undefined ? currentBody : String(payload.body || "");
    const oldFile = notePath(current);
    const newFile = notePath(updated);
    await mkdir(path.dirname(newFile), { recursive: true });
    await writeFile(newFile, body, "utf8");
    if (oldFile !== newFile) await rm(oldFile, { force: true });
    index.notes[position] = updated;
    await writeIndex(index);
    return hydrate(updated, true);
  }

  async function create(payload = {}) {
    return mutate(async () => {
      const index = await readIndex();
      const now = new Date().toISOString();
      const note = {
        id: randomUUID(),
        title: cleanText(payload.title, 120) || "未命名手记",
        domain: cleanDomain(payload.domain),
        tags: cleanTags(payload.tags),
        favorite: Boolean(payload.favorite),
        published: Boolean(payload.published),
        archived: false,
        createdAt: now,
        updatedAt: now
      };
      await writeFile(notePath(note), String(payload.body || ""), "utf8");
      index.notes.push(note);
      await writeIndex(index);
      return hydrate(note, true);
    });
  }

  async function list(filters = {}) {
    const index = await readIndex();
    const query = cleanText(filters.query || filters.q, 120).toLowerCase();
    const domain = NOTE_DOMAINS.includes(filters.domain) ? filters.domain : "";
    const tag = cleanText(filters.tag, 28).toLowerCase();
    const includeArchived = filters.archived === true || filters.archived === "true";
    const favoriteOnly = filters.favorite === true || filters.favorite === "true";
    const publishedOnly = filters.published === true || filters.published === "true";
    const hydrated = await Promise.all(index.notes.map((note) => hydrate(note)));
    return hydrated
      .filter((note) => includeArchived ? note.archived : !note.archived)
      .filter((note) => !domain || note.domain === domain)
      .filter((note) => !favoriteOnly || note.favorite)
      .filter((note) => !publishedOnly || note.published)
      .filter((note) => !tag || note.tags.some((item) => item.toLowerCase() === tag))
      .filter((note) => !query || `${note.title} ${note.excerpt} ${note.tags.join(" ")}`.toLowerCase().includes(query))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  async function get(id) {
    const index = await readIndex();
    const note = index.notes.find((item) => item.id === id);
    if (!note) throw new Error("Note not found");
    return hydrate(note, true);
  }

  async function update(id, payload = {}) {
    return mutate(() => updateUnlocked(id, payload));
  }

  async function duplicate(id) {
    return mutate(async () => {
      const source = await get(id);
      const index = await readIndex();
      const now = new Date().toISOString();
      const copy = {
        id: randomUUID(),
        title: `${source.title} - 副本`,
        domain: source.domain,
        tags: source.tags,
        favorite: false,
        published: false,
        archived: false,
        createdAt: now,
        updatedAt: now
      };
      await writeFile(notePath(copy), source.body, "utf8");
      index.notes.push(copy);
      await writeIndex(index);
      return hydrate(copy, true);
    });
  }

  async function archive(id) {
    return mutate(() => updateUnlocked(id, { archived: true }));
  }

  async function restore(id) {
    return mutate(() => updateUnlocked(id, { archived: false }));
  }

  async function remove(id, confirmation) {
    return mutate(async () => {
      const index = await readIndex();
      const position = index.notes.findIndex((note) => note.id === id);
      if (position === -1) throw new Error("Note not found");
      const note = index.notes[position];
      if (!note.archived) throw new Error("Archive the note before permanent deletion");
      if (String(confirmation || "") !== note.title) throw new Error("Confirmation must exactly match the note title");
      await rm(notePath(note), { force: true });
      index.notes.splice(position, 1);
      await writeIndex(index);
      return { ok: true, id };
    });
  }

  async function exportMarkdown(id) {
    return mutate(async () => {
      const note = await get(id);
      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `${stamp}-${fileSafe(note.title)}-${note.id.slice(0, 8)}.md`;
      const file = path.join(exportsDir, fileName);
      const frontmatter = [
        "---",
        `title: ${JSON.stringify(note.title)}`,
        `domain: ${note.domain}`,
        `tags: ${JSON.stringify(note.tags)}`,
        `published: ${Boolean(note.published)}`,
        `createdAt: ${note.createdAt}`,
        `updatedAt: ${note.updatedAt}`,
        "---",
        ""
      ].join("\n");
      const content = `${frontmatter}${note.body}\n`;
      await writeFile(file, content, "utf8");
      return { ok: true, fileName, path: file, content };
    });
  }

  async function saveAttachment(payload = {}) {
    return mutate(async () => {
      const mime = cleanText(payload.mime, 80).toLowerCase();
      const extension = MIME_EXTENSIONS.get(mime);
      if (!extension) throw new Error("Only PNG, JPEG, WebP and GIF attachments are supported");
      const encoded = String(payload.base64 || "").replace(/^data:[^;]+;base64,/, "");
      const bytes = Buffer.from(encoded, "base64");
      if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES) throw new Error("Attachment must be between 1 byte and 8 MB");
      const fileName = `${randomUUID()}${extension}`;
      const file = path.join(attachmentsDir, fileName);
      await writeFile(file, bytes);
      return {
        ok: true,
        fileName,
        name: cleanText(payload.name, 120) || fileName,
        mime,
        bytes: bytes.length,
        url: `/api/notebook/attachments/${encodeURIComponent(fileName)}`
      };
    });
  }

  async function readAttachment(fileName) {
    const safeName = path.basename(String(fileName || ""));
    const file = path.resolve(attachmentsDir, safeName);
    if (!within(file, baseDir) || !existsSync(file)) throw new Error("Attachment not found");
    const extension = path.extname(safeName).toLowerCase();
    const mime = [...MIME_EXTENSIONS.entries()].find(([, ext]) => ext === extension)?.[0] || "application/octet-stream";
    return { fileName: safeName, mime, body: await readFile(file) };
  }

  async function overview() {
    const index = await readIndex();
    const hydrated = await Promise.all(index.notes.map((note) => hydrate(note)));
    const active = hydrated.filter((note) => !note.archived);
    const domains = Object.fromEntries(NOTE_DOMAINS.map((domain) => [domain, active.filter((note) => note.domain === domain).length]));
    return {
      total: active.length,
      archived: hydrated.length - active.length,
      favorites: active.filter((note) => note.favorite).length,
      published: active.filter((note) => note.published).length,
      inbox: domains.inbox,
      domains,
      tags: [...new Set(active.flatMap((note) => note.tags))].sort((a, b) => a.localeCompare(b, "zh-CN")),
      recent: active.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)).slice(0, 6)
    };
  }

  return {
    root: baseDir,
    ensure,
    list,
    get,
    create,
    update,
    duplicate,
    archive,
    restore,
    remove,
    exportMarkdown,
    saveAttachment,
    readAttachment,
    overview
  };
}
