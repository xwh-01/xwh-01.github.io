import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAgentNewConversationTarget,
  buildAgentThreadTarget,
  skillPrompt
} from "../lib/agent-links.js";

test("Codex keeps its known deep links", () => {
  assert.equal(buildAgentThreadTarget({ id: "codex" }, { id: "thread-1" }), "codex://threads/thread-1");
  const target = new URL(buildAgentNewConversationTarget({ id: "codex" }, "Use this Skill"));
  assert.equal(target.protocol, "codex:");
  assert.equal(target.searchParams.get("prompt"), "Use this Skill");
});

test("unknown agents fall back instead of inventing a URL", () => {
  assert.equal(buildAgentThreadTarget({ id: "other" }, { id: "thread-1" }), null);
  assert.equal(buildAgentNewConversationTarget({ id: "other" }, "hello"), null);
  assert.match(skillPrompt("research-data"), /research-data/);
});

test("unsafe configured protocols are rejected", () => {
  assert.throws(
    () => buildAgentNewConversationTarget({ newConversationUrlTemplate: "javascript:{prompt}" }, "hello"),
    /Unsafe Agent link protocol/
  );
});
