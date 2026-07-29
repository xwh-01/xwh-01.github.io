import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("personal notebook MCP exposes safe local note tools over stdio", async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(process.cwd(), "mcp", "notebook-server.mjs")],
    cwd: process.cwd(),
    stderr: "pipe"
  });
  const client = new Client({ name: "personal-notebook-test", version: "1.0.0" });
  try {
    await client.connect(transport);
    const listed = await client.listTools();
    const names = listed.tools.map((tool) => tool.name);
    for (const expected of [
      "notebook_overview",
      "search_notes",
      "read_note",
      "prepare_notes_for_summary",
      "create_note",
      "update_note",
      "create_summary_note",
      "set_note_published",
      "build_public_snapshot"
    ]) {
      assert.ok(names.includes(expected), `${expected} is missing`);
    }
    const overview = await client.callTool({ name: "notebook_overview", arguments: {} });
    assert.equal(overview.isError, undefined);
    assert.match(overview.content[0].text, /"total"/);
  } finally {
    await client.close();
  }
});
