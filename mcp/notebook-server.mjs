import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";

import { NOTE_DOMAINS, createNotebookStore } from "../lib/notebook.js";

const execFileAsync = promisify(execFile);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const store = createNotebookStore(path.join(projectRoot, "notebook"));
const domainSchema = z.enum(NOTE_DOMAINS);
const server = new McpServer({
  name: "personal-notebook",
  version: "1.0.0"
});

function result(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text }] };
}

function failure(error) {
  return {
    isError: true,
    content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }]
  };
}

function publicMetadata(note) {
  const { body, ...metadata } = note;
  return metadata;
}

server.registerTool("notebook_overview", {
  title: "查看个人笔记概况",
  description: "读取本机个人笔记的数量、分类、标签和最近更新，不返回正文。",
  inputSchema: {}
}, async () => {
  try {
    return result(await store.overview());
  } catch (error) {
    return failure(error);
  }
});

server.registerTool("search_notes", {
  title: "搜索个人笔记",
  description: "按关键词、分类、标签、收藏或公开状态搜索本机笔记，返回摘要列表。",
  inputSchema: {
    query: z.string().max(120).optional(),
    domain: domainSchema.optional(),
    tag: z.string().max(28).optional(),
    favorite: z.boolean().optional(),
    published: z.boolean().optional(),
    archived: z.boolean().optional(),
    limit: z.number().int().min(1).max(50).default(20)
  }
}, async ({ limit, ...filters }) => {
  try {
    const notes = await store.list(filters);
    return result({ count: Math.min(notes.length, limit), notes: notes.slice(0, limit).map(publicMetadata) });
  } catch (error) {
    return failure(error);
  }
});

server.registerTool("read_note", {
  title: "读取一篇个人笔记",
  description: "按笔记 ID 读取完整 Markdown 正文和元数据。",
  inputSchema: {
    id: z.string().min(1)
  }
}, async ({ id }) => {
  try {
    return result(await store.get(id));
  } catch (error) {
    return failure(error);
  }
});

server.registerTool("prepare_notes_for_summary", {
  title: "准备笔记总结材料",
  description: "把指定笔记或搜索结果整理为一个有长度限制的上下文包，供 Codex 总结、提炼或建立关联。",
  inputSchema: {
    ids: z.array(z.string().min(1)).max(20).optional(),
    query: z.string().max(120).optional(),
    domain: domainSchema.optional(),
    focus: z.string().max(240).optional(),
    maxNotes: z.number().int().min(1).max(20).default(8),
    maxCharactersPerNote: z.number().int().min(500).max(20000).default(6000)
  }
}, async ({ ids, query, domain, focus, maxNotes, maxCharactersPerNote }) => {
  try {
    const selected = ids?.length
      ? await Promise.all(ids.slice(0, maxNotes).map((id) => store.get(id)))
      : await Promise.all((await store.list({ query, domain })).slice(0, maxNotes).map((note) => store.get(note.id)));
    return result({
      focus: focus || "提炼核心观点、行动项、未解决问题和笔记之间的关联",
      noteCount: selected.length,
      notes: selected.map((note) => ({
        id: note.id,
        title: note.title,
        domain: note.domain,
        tags: note.tags,
        updatedAt: note.updatedAt,
        body: note.body.slice(0, maxCharactersPerNote)
      }))
    });
  } catch (error) {
    return failure(error);
  }
});

server.registerTool("create_note", {
  title: "创建本地笔记",
  description: "在本机工作台中新建 Markdown 笔记。新笔记默认是私人草稿。",
  inputSchema: {
    title: z.string().min(1).max(120),
    domain: domainSchema.default("notes"),
    tags: z.array(z.string().max(28)).max(12).default([]),
    body: z.string().default("")
  }
}, async (payload) => {
  try {
    return result(await store.create({ ...payload, published: false }));
  } catch (error) {
    return failure(error);
  }
});

server.registerTool("update_note", {
  title: "更新本地笔记",
  description: "更新指定笔记的标题、分类、标签、正文或收藏状态；不会自动公开。",
  inputSchema: {
    id: z.string().min(1),
    title: z.string().min(1).max(120).optional(),
    domain: domainSchema.optional(),
    tags: z.array(z.string().max(28)).max(12).optional(),
    body: z.string().optional(),
    favorite: z.boolean().optional()
  }
}, async ({ id, ...payload }) => {
  try {
    return result(await store.update(id, payload));
  } catch (error) {
    return failure(error);
  }
});

server.registerTool("create_summary_note", {
  title: "保存 Codex 总结",
  description: "把 Codex 已经生成的总结保存为一篇新的私人笔记，并记录来源笔记 ID。",
  inputSchema: {
    title: z.string().min(1).max(120),
    summary: z.string().min(1),
    sourceIds: z.array(z.string().min(1)).max(20).default([]),
    tags: z.array(z.string().max(28)).max(10).default([])
  }
}, async ({ title, summary, sourceIds, tags }) => {
  try {
    const sourceBlock = sourceIds.length
      ? `> 来源笔记：${sourceIds.map((id) => `\`${id}\``).join("、")}\n\n`
      : "";
    return result(await store.create({
      title,
      domain: "notes",
      tags: [...new Set(["Codex总结", ...tags])],
      body: `${sourceBlock}${summary.trim()}\n`,
      published: false
    }));
  } catch (error) {
    return failure(error);
  }
});

server.registerTool("set_note_published", {
  title: "设置笔记公开状态",
  description: "明确发布或撤下一篇笔记。只有 published=true 且未归档的笔记会进入 GitHub Pages 静态快照。",
  inputSchema: {
    id: z.string().min(1),
    published: z.boolean()
  }
}, async ({ id, published }) => {
  try {
    return result(await store.update(id, { published }));
  } catch (error) {
    return failure(error);
  }
});

server.registerTool("build_public_snapshot", {
  title: "生成公开只读快照",
  description: "重新生成公开站点快照。它只包含主动公开且未归档的笔记，不包含写入 API 或私人草稿。",
  inputSchema: {}
}, async () => {
  try {
    const { stdout, stderr } = await execFileAsync("npm", ["run", "build"], {
      cwd: projectRoot,
      timeout: 120000,
      maxBuffer: 1024 * 1024
    });
    return result({ ok: true, output: `${stdout}\n${stderr}`.trim() });
  } catch (error) {
    return failure(error);
  }
});

server.registerResource(
  "notebook-overview",
  "notebook://overview",
  { title: "个人笔记概况", description: "本机笔记数量、分类、标签与最近更新", mimeType: "application/json" },
  async (uri) => ({
    contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(await store.overview(), null, 2) }]
  })
);

server.registerPrompt("summarize-notes", {
  title: "总结个人笔记",
  description: "让 Codex 搜索或读取本地笔记，给出总结，并在得到确认后保存为新的私人笔记。",
  argsSchema: {
    query: z.string().optional(),
    focus: z.string().optional()
  }
}, async ({ query = "", focus = "" }) => ({
  messages: [{
    role: "user",
    content: {
      type: "text",
      text: [
        "请使用 personal-notebook MCP 的 prepare_notes_for_summary 工具读取材料。",
        query ? `搜索范围：${query}` : "如果范围不明确，先列出最近笔记并询问我选择哪些。",
        focus ? `总结重点：${focus}` : "总结核心观点、行动项、未解决问题和笔记之间的关联。",
        "先在对话中展示总结；只有我明确要求保存时，才调用 create_summary_note。",
        "不要自动公开总结。"
      ].join("\n")
    }
  }]
}));

await store.ensure();
await server.connect(new StdioServerTransport());
console.error("personal-notebook MCP ready");
