import test from "node:test";
import assert from "node:assert/strict";

import { importBookmarkFolder, mergeResourceState, resourceCategoryCounts } from "../lib/resources.js";

const bookmarks = {
  roots: {
    bookmark_bar: {
      type: "folder",
      name: "书签栏",
      children: [
        { type: "folder", name: "Design", children: [{ type: "url", name: "(3) Mobbin", url: "https://mobbin.com/", date_added: "1" }] },
        { type: "folder", name: "Design", children: [
          { type: "url", name: "React Bits", url: "https://reactbits.dev/", date_added: "2" },
          { type: "url", name: "Godly", url: "https://godly.website/", date_added: "3" }
        ] }
      ]
    }
  }
};

test("imports the largest matching Chrome bookmark folder with stable metadata", () => {
  const resources = importBookmarkFolder(bookmarks, "Design");
  assert.equal(resources.length, 2);
  assert.equal(resources[0].domain, "reactbits.dev");
  assert.equal(resources[0].categoryId, "motion");
  assert.match(resources[0].id, /^reactbits-dev-/);
});

test("merges visit state and hides removed resources without changing the catalog", () => {
  const catalog = importBookmarkFolder(bookmarks, "Design");
  const resources = mergeResourceState(catalog, {
    removedIds: [catalog[1].id],
    visits: { [catalog[0].id]: { lastVisitedAt: "2026-07-18T00:00:00.000Z" } }
  });
  assert.equal(catalog.length, 2);
  assert.equal(resources.length, 1);
  assert.equal(resources[0].lastVisitedAt, "2026-07-18T00:00:00.000Z");
});

test("counts only categories represented by visible resources", () => {
  const counts = resourceCategoryCounts(importBookmarkFolder(bookmarks, "Design"));
  assert.deepEqual(counts.map((item) => [item.id, item.count]), [["ui-ux", 1], ["motion", 1]]);
});
