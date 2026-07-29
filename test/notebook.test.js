import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";

import { createNotebookStore } from "../lib/notebook.js";

const TEST_ROOT = path.join(process.cwd(), ".tmp-tests", "notebook");

async function freshStore(name) {
  const root = path.join(TEST_ROOT, name);
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  const store = createNotebookStore(root);
  await store.ensure();
  return store;
}

test.after(async () => {
  await rm(path.join(process.cwd(), ".tmp-tests"), { recursive: true, force: true });
});

test("creates, searches and updates Markdown notes", async () => {
  const store = await freshStore("crud");
  const created = await store.create({
    title: "山风来信",
    domain: "journal",
    tags: ["夏日", "散步"],
    body: "# 傍晚\n\n河岸有风。"
  });
  assert.equal(created.domain, "journal");
  assert.match(created.body, /河岸有风/);

  const found = await store.list({ query: "河岸" });
  assert.equal(found.length, 1);
  assert.equal(found[0].title, "山风来信");

  const updated = await store.update(created.id, { favorite: true, domain: "memories", body: "留下这阵风。" });
  assert.equal(updated.favorite, true);
  assert.equal(updated.domain, "memories");
  assert.equal((await store.list({ favorite: true })).length, 1);
});

test("keeps drafts private until a note is explicitly published", async () => {
  const store = await freshStore("publishing");
  const draft = await store.create({ title: "私人草稿", domain: "notes", body: "还没有准备好。" });
  const publicNote = await store.create({ title: "公开文章", domain: "notes", body: "可以分享。", published: true });
  assert.equal((await store.list({ published: true })).length, 1);
  assert.equal((await store.list({ published: true }))[0].id, publicNote.id);
  await store.update(draft.id, { published: true });
  assert.equal((await store.list({ published: true })).length, 2);
  await store.archive(publicNote.id);
  assert.equal((await store.list({ published: true })).length, 1);
});

test("duplicates, archives, restores and enforces deletion confirmation", async () => {
  const store = await freshStore("lifecycle");
  const note = await store.create({ title: "旧神社", body: "石阶上的青苔。" });
  const copy = await store.duplicate(note.id);
  assert.equal(copy.title, "旧神社 - 副本");

  await store.archive(note.id);
  assert.equal((await store.list()).length, 1);
  assert.equal((await store.list({ archived: true })).length, 1);
  await assert.rejects(() => store.remove(note.id, "wrong"), /exactly match/);

  await store.restore(note.id);
  assert.equal((await store.list()).length, 2);
  await store.archive(note.id);
  assert.deepEqual(await store.remove(note.id, "旧神社"), { ok: true, id: note.id });
});

test("exports Markdown and stores validated image attachments", async () => {
  const store = await freshStore("files");
  const note = await store.create({ title: "萤火", domain: "ideas", tags: ["夜"], body: "微光。" });
  const exported = await store.exportMarkdown(note.id);
  const content = await readFile(exported.path, "utf8");
  assert.match(content, /title: "萤火"/);
  assert.match(content, /微光/);

  const attachment = await store.saveAttachment({
    name: "pixel.png",
    mime: "image/png",
    base64: Buffer.from([137, 80, 78, 71]).toString("base64")
  });
  const loaded = await store.readAttachment(attachment.fileName);
  assert.equal(loaded.mime, "image/png");
  assert.equal(loaded.body.length, 4);
});
