import assert from "node:assert/strict";
import test from "node:test";
import { preparePublicMarkdown, publicMediaReferences } from "../lib/public-assets.js";

test("published Markdown rewrites local attachments to static media URLs", () => {
  const fileName = "26b3a313-a2e2-4854-8354-67c54f646ace.webp";
  const result = preparePublicMarkdown(`![map](/api/notebook/attachments/${fileName})`);
  assert.equal(result.body, `![map](/media/${fileName})`);
  assert.deepEqual(result.attachments, [fileName]);
  assert.deepEqual(publicMediaReferences(result.body), [fileName]);
});

test("duplicate attachment references are copied only once", () => {
  const source = "![a](/api/notebook/attachments/photo.png)\n![b](/api/notebook/attachments/photo.png)";
  assert.deepEqual(preparePublicMarkdown(source).attachments, ["photo.png"]);
});

test("unsafe attachment paths are rejected", () => {
  assert.throws(
    () => preparePublicMarkdown("![x](/api/notebook/attachments/%2e%2e%2fsecret.png)"),
    /Unsafe attachment file name/,
  );
});
