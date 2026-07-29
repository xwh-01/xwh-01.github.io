import test from "node:test";
import assert from "node:assert/strict";

import {
  classifySkillLifecycle,
  computeAssetState,
  findDuplicateGroups,
  isSkillProtected,
  pickSkillCategory,
  pickWorkflow
} from "../lib/core.js";

const NOW = new Date("2026-07-13T12:00:00.000Z");

test("classifies skill lifecycle at the 30 and 90 day boundaries", () => {
  assert.equal(classifySkillLifecycle("2026-06-14T12:00:00.000Z", NOW).id, "active");
  assert.equal(classifySkillLifecycle("2026-05-14T12:00:00.000Z", NOW).id, "low");
  assert.equal(classifySkillLifecycle("2026-03-01T12:00:00.000Z", NOW).id, "archive");
  assert.equal(classifySkillLifecycle(null, NOW).id, "unobserved");
  assert.equal(classifySkillLifecycle(null, NOW).actionable, false);
});

test("only treats an unobserved skill as archive-ready with an explicit override", () => {
  const result = classifySkillLifecycle(null, NOW, { lifecycle: "archive" });
  assert.equal(result.id, "archive");
  assert.equal(result.actionable, true);
});

test("respects an explicit keep override", () => {
  const result = classifySkillLifecycle(null, NOW, { lifecycle: "core" });
  assert.equal(result.id, "core");
  assert.equal(result.actionable, false);
});

test("marks missing and overdue durable assets", () => {
  const missing = computeAssetState({ path: "", cadenceDays: 14 }, {}, NOW);
  assert.equal(missing.id, "missing");

  const overdue = computeAssetState(
    { path: "/tmp/demo", cadenceDays: 14 },
    { lastOpenedAt: "2026-06-01T12:00:00.000Z" },
    NOW,
    { exists: true, modifiedAt: "2026-05-01T12:00:00.000Z" }
  );
  assert.equal(overdue.id, "revisit");
});

test("groups exact duplicate skill names from different roots", () => {
  const groups = findDuplicateGroups([
    { name: "daily-record", path: "/a/daily-record", description: "Record a day" },
    { name: "daily-record", path: "/b/daily-record", description: "Record a day" },
    { name: "video-card", path: "/a/video-card", description: "Make cards" }
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].kind, "same-name");
  assert.equal(groups[0].skills.length, 2);
});

test("assigns a skill to the strongest workflow keyword match", () => {
  const workflows = [
    { id: "video", keywords: ["video", "animation"] },
    { id: "system", keywords: ["skill", "agent"] }
  ];
  assert.equal(pickWorkflow({ name: "video-card", description: "Animate video cards" }, workflows), "video");
});

test("assigns every skill to the strongest capability category", () => {
  const categories = [
    { id: "writing", nameKeywords: ["writer", "copywriting"], keywords: ["内容", "文案"] },
    { id: "video", nameKeywords: ["video", "ffmpeg"], keywords: ["视频", "剪辑"] }
  ];
  assert.equal(pickSkillCategory({ name: "video-frames", description: "提取视频画面" }, categories), "video");
  assert.equal(pickSkillCategory({ name: "blog-writer", description: "撰写内容" }, categories), "writing");
});

test("protects starred skills from every deletion path", () => {
  assert.equal(isSkillProtected({ starred: true, lifecycle: { id: "active" } }), true);
  assert.equal(isSkillProtected({ starred: false, lifecycle: { id: "core" } }), true);
  assert.equal(isSkillProtected({ starred: false, lifecycle: { id: "low" } }), false);
});
