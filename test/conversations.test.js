import test from "node:test";
import assert from "node:assert/strict";

import {
  cleanConversationText,
  extractSessionRecord,
  enrichWorkflowsWithThreads
} from "../lib/conversations.js";

test("cleanConversationText removes injected context and request heading", () => {
  const source = `<environment_context>\n<cwd>/tmp</cwd>\n</environment_context>\n<in-app-browser-context source="ambient-ui-state">ignored</in-app-browser-context>\n## My request for Codex:\n请帮我处理周数据`;
  assert.equal(cleanConversationText(source), "请帮我处理周数据");
});

test("extractSessionRecord derives stable id, cwd and readable title", () => {
  const jsonl = [
    JSON.stringify({ type: "session_meta", payload: { id: "00000000-0000-7000-8000-000000000001", cwd: "/Projects/Channel Operations", timestamp: "2026-07-14T09:00:00Z" } }),
    JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "## My request for Codex:\n审阅 LIVE tips 脚本并给出修改建议" } })
  ].join("\n");
  const result = extractSessionRecord(jsonl, "2026-07-14T10:00:00Z", "/tmp/session.jsonl");
  assert.equal(result.id, "00000000-0000-7000-8000-000000000001");
  assert.equal(result.cwd, "/Projects/Channel Operations");
  assert.equal(result.title, "审阅 LIVE tips 脚本并给出修改建议");
});

test("extractSessionRecord ignores injected AGENTS instructions", () => {
  const jsonl = [
    JSON.stringify({ type: "session_meta", payload: { id: "019f5f59-6ce3-7f91-9901-15c527000f61", cwd: "/Projects/Channel Operations" } }),
    JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "# AGENTS.md instructions for /Projects" } }),
    JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "处理本周渠道评论洞察" } })
  ].join("\n");
  const result = extractSessionRecord(jsonl, "2026-07-14T10:00:00Z");
  assert.equal(result.title, "处理本周渠道评论洞察");
});

test("extractSessionRecord skips attachment and IDE context when naming a conversation", () => {
  const jsonl = [
    JSON.stringify({ type: "session_meta", payload: { id: "019f5f59-6ce3-7f91-9901-15c527000f62", cwd: "/Projects/workspace" } }),
    JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "# Files mentioned by the user:\n\n## codex-clipboard-example.png: /var/folders/example.png\n\n## My request for Codex:\n帮我重新设计工作台首页" } }),
    JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "# Context from my IDE setup:\n## Open tabs:\n- app.js\n\n## My request for Codex:\n继续调整第三层页面比例" } })
  ].join("\n");
  const result = extractSessionRecord(jsonl, "2026-07-20T10:00:00Z");
  assert.equal(result.title, "帮我重新设计工作台首页");
  assert.ok(!result.text.includes("codex-clipboard"));
  assert.ok(!result.text.includes("Open tabs"));
});

test("extractSessionRecord uses an unnamed fallback for an attachment-only message", () => {
  const jsonl = [
    JSON.stringify({ type: "session_meta", payload: { id: "019f5f59-6ce3-7f91-9901-15c527000f63", cwd: "/Projects/workspace" } }),
    JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "## codex-clipboard-example.png: /var/folders/example.png" } })
  ].join("\n");
  const result = extractSessionRecord(jsonl, "2026-07-20T10:00:00Z");
  assert.equal(result.title, "未命名 Agent 对话");
});

test("extractSessionRecord skips opaque ids and removes markdown from the readable title", () => {
  const jsonl = [
    JSON.stringify({ type: "session_meta", payload: { id: "019f5f59-6ce3-7f91-9901-15c527000f64", cwd: "/Projects/workspace" } }),
    JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "019f5f59-6ce3-7f91-9901-15c527000f64" } }),
    JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "请继续维护 **Social Media Picture Playground**" } })
  ].join("\n");
  const result = extractSessionRecord(jsonl, "2026-07-20T10:00:00Z");
  assert.equal(result.title, "请继续维护 Social Media Picture Playground");
});

test("extractSessionRecord reads a Claude Code style local JSONL message", () => {
  const jsonl = JSON.stringify({
    type: "user",
    sessionId: "claude-session-123",
    cwd: "/Projects/example",
    timestamp: "2026-07-22T09:00:00Z",
    message: { role: "user", content: [{ type: "text", text: "整理项目发布计划" }] }
  });
  const result = extractSessionRecord(jsonl, "2026-07-22T10:00:00Z");
  assert.equal(result.id, "claude-session-123");
  assert.equal(result.cwd, "/Projects/example");
  assert.equal(result.title, "整理项目发布计划");
});

test("enrichWorkflowsWithThreads assigns latest thread and monthly fixed window", () => {
  const workflows = [{
    id: "channel-ops",
    name: "Channel Operations",
    keywords: ["channel", "周数据"],
    pathHints: ["Channel Operations"],
    stages: [{ id: "weekly", name: "周数据处理", keywords: ["周数据", "weekly data"] }],
    fixedWindows: [{ id: "weekly-data", name: "处理周数据", cadence: "monthly", keywords: ["周数据", "weekly data"] }]
  }];
  const threads = [{
    id: "00000000-0000-7000-8000-000000000001",
    title: "处理 7 月渠道周数据",
    text: "处理周数据并生成报告",
    cwd: "/Projects/Channel Operations",
    updatedAt: "2026-07-14T10:00:00Z"
  }];
  const [workflow] = enrichWorkflowsWithThreads(workflows, threads, new Date("2026-07-14T12:00:00Z"));
  assert.equal(workflow.latestThread.id, threads[0].id);
  assert.equal(workflow.stages[0].latestThread.id, threads[0].id);
  assert.equal(workflow.fixedWindows[0].thread.id, threads[0].id);
  assert.equal(workflow.fixedWindows[0].isCurrentMonth, true);
});
