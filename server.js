import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import {
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile
} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  classifySkillLifecycle,
  computeAssetState,
  findDuplicateGroups,
  isSkillProtected,
  pickSkillCategory,
  pickWorkflow
} from "./lib/core.js";
import { enrichWorkflowsWithThreads, extractSessionRecord } from "./lib/conversations.js";
import {
  buildAgentNewConversationTarget,
  buildAgentThreadTarget,
  skillPrompt,
  threadPrompt
} from "./lib/agent-links.js";
import { mergeResourceState, resourceCategoryCounts } from "./lib/resources.js";
import { createNotebookStore } from "./lib/notebook.js";
import { applySecurityHeaders, validateApiRequest } from "./lib/request-security.js";

const PORT = Number(process.env.PORT || 4178);
const HOST = process.env.HOST || "127.0.0.1";
const PROJECT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(PROJECT_DIR, "public");
const DATA_DIR = path.join(PROJECT_DIR, "data");
const WORKSPACE_FILE = path.join(DATA_DIR, "workspace.json");
const ACTIVITY_FILE = path.join(DATA_DIR, "activity.json");
const DESCRIPTION_ZH_FILE = path.join(DATA_DIR, "skill-descriptions.zh.json");
const CLEANUP_SELECTION_FILE = path.join(DATA_DIR, "cleanup-selection.json");
const WEB_RESOURCES_FILE = path.join(DATA_DIR, "web-resources.json");
const RESOURCE_STATE_FILE = path.join(DATA_DIR, "resource-state.json");
const ENVIRONMENT_FILE = path.join(DATA_DIR, "environment.json");
const SITE_CONTENT_FILE = path.join(DATA_DIR, "site-content.json");
const NOTEBOOK_DIR = path.join(PROJECT_DIR, "notebook");
const CLEANUP_AFTER_DAYS = 20;
const DEFAULT_ENVIRONMENT = {
  agent: { id: "codex", displayName: "Codex", applicationName: "Codex", openMode: "deep-link", copyPromptFallback: true },
  scan: {}
};
const HAS_ENVIRONMENT = existsSync(ENVIRONMENT_FILE);
const ENVIRONMENT = HAS_ENVIRONMENT ? loadEnvironmentFile() : DEFAULT_ENVIRONMENT;
const configuredSkillRoots = Array.isArray(ENVIRONMENT.scan?.skillRoots) ? ENVIRONMENT.scan.skillRoots : [];
const configuredSessionRoots = Array.isArray(ENVIRONMENT.scan?.sessionRoots) ? ENVIRONMENT.scan.sessionRoots : [];
const ARCHIVE_ROOT = expandHome(process.env.SKILL_ARCHIVE_ROOT || ENVIRONMENT.scan?.skillArchiveRoot || (HAS_ENVIRONMENT ? path.join(PROJECT_DIR, "skill-archive") : "~/.codex/skill-archive"));
const ROOTS = (process.env.SKILL_ROOTS ? process.env.SKILL_ROOTS.split(":") : HAS_ENVIRONMENT ? configuredSkillRoots : ["~/.codex/skills", "~/.agents/skills"])
  .map(expandHome);
const SESSION_ROOTS = (HAS_ENVIRONMENT ? configuredSessionRoots : ["~/.codex/sessions", "~/.codex/archived_sessions"]).map(expandHome);

let cache = null;
const notebookStore = createNotebookStore(NOTEBOOK_DIR);

async function publicSiteData() {
  const [site, notes] = await Promise.all([
    readJson(SITE_CONTENT_FILE, { profile: {}, projects: [], solutions: [], resources: [] }),
    notebookStore.list({ published: true })
  ]);
  return { ...site, notes };
}

function expandHome(value) {
  return String(value || "").replace(/^~(?=$|\/)/, os.homedir());
}

function loadEnvironmentFile() {
  try { return JSON.parse(readFileSync(ENVIRONMENT_FILE, "utf8")); }
  catch { return DEFAULT_ENVIRONMENT; }
}

function isInside(child, parent) {
  const relative = path.relative(parent, child);
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(JSON.stringify(data, null, 2));
}

function sendText(res, status, text, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "content-type": type });
  res.end(text);
}

function sendBinary(res, status, body, type, fileName = "") {
  const headers = {
    "content-type": type,
    "content-length": body.length,
    "cache-control": "private, max-age=3600"
  };
  if (fileName) headers["content-disposition"] = `inline; filename="${fileName.replace(/["\\]/g, "")}"`;
  res.writeHead(status, headers);
  res.end(body);
}

async function requestICloudDownload(file) {
  await new Promise((resolve) => {
    const child = spawn("/usr/bin/brctl", ["download", file], { stdio: "ignore" });
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      resolve();
    }, 2500);
    child.on("error", () => {
      clearTimeout(timer);
      resolve();
    });
    child.on("close", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function readFileWithRetry(file, options) {
  let lastError;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await readFile(file, options);
    } catch (error) {
      lastError = error;
      const temporaryICloudRead = error?.errno === -11 || error?.code === "EAGAIN";
      if (!temporaryICloudRead || attempt === 7) throw error;
      if (attempt === 0) await requestICloudDownload(file);
      await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFileWithRetry(file, "utf8"));
  } catch {
    return structuredClone(fallback);
  }
}

async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function readRequestJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 12 * 1024 * 1024) throw new Error("Request body is too large");
  }
  return JSON.parse(body || "{}");
}

async function findSkillFiles(dir, depth = 0) {
  if (depth > 4 || !existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".system") continue;
    const full = path.join(dir, entry.name);
    const candidate = path.join(full, "SKILL.md");
    if (existsSync(candidate)) found.push(candidate);
    found.push(...(await findSkillFiles(full, depth + 1)));
  }
  return found;
}

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const data = {};
  if (!match) return { data, body: content };
  const lines = match[1].split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const pair = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!pair) continue;
    const [, key, rawValue] = pair;
    if ([">", "|", ">-", "|-"].includes(rawValue.trim())) {
      const chunks = [];
      while (index + 1 < lines.length && (/^\s+/.test(lines[index + 1]) || !lines[index + 1].trim())) {
        index += 1;
        if (lines[index].trim()) chunks.push(lines[index].trim());
      }
      data[key] = rawValue.trim().startsWith("|") ? chunks.join("\n") : chunks.join(" ");
      continue;
    }
    data[key] = rawValue.replace(/^["']|["']$/g, "").trim();
  }
  return { data, body: content.slice(match[0].length) };
}

function extractWorkflow(body) {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex(
    (line) => /workflow|work flow|工作流|流程/i.test(line) && /^#{1,3}\s+/.test(line)
  );
  if (start === -1) return [];
  const items = [];
  for (const line of lines.slice(start + 1, start + 80)) {
    if (/^#{1,3}\s+/.test(line) && items.length) break;
    const match = line.match(/^\s*(?:\d+\.|-|\*)\s+(.+)$/);
    if (match) items.push(match[1].replace(/`/g, "").trim());
    if (items.length >= 8) break;
  }
  return items;
}

function extractReferences(body, allNames, ownName) {
  const refs = new Set();
  const lowerBody = body.toLowerCase();
  for (const name of allNames) {
    if (!name || name === ownName || name.length < 4) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|[^a-z0-9_-])${escaped}([^a-z0-9_-]|$)`, "i").test(lowerBody)) refs.add(name);
  }
  return [...refs].sort((a, b) => a.localeCompare(b));
}

function conciseChineseDescription(value) {
  const cleaned = String(value || "")
    .replace(/\s+/g, " ")
    .replace(/^(?:#+\s*)+/, "")
    .trim();
  const core = cleaned.split(/\s+(?:Use when|Trigger(?:s)? on|触发场景|适用场景|使用场景)[:：]?/i)[0].trim();
  const firstSentence = core.match(/^.{8,72}?[。！？]/u)?.[0];
  if (firstSentence) return firstSentence;
  if (core.length <= 74) return core;
  return `${core.slice(0, 72).replace(/[，、；：,.\s]+$/u, "")}…`;
}

async function runGit(args, cwd, timeout = 5000) {
  return new Promise((resolve) => {
    const child = spawn("git", args, { cwd });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeout);
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: 1, stdout: "", stderr: error.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

async function gitInfo(skillDir) {
  const rootResult = await runGit(["rev-parse", "--show-toplevel"], skillDir, 2500);
  if (rootResult.code !== 0) return { hasGit: false };
  const repo = rootResult.stdout;
  const [remote, branch, localDate, status] = await Promise.all([
    runGit(["config", "--get", "remote.origin.url"], repo, 2500),
    runGit(["branch", "--show-current"], repo, 2500),
    runGit(["log", "-1", "--format=%cI"], repo, 2500),
    runGit(["status", "--short"], repo, 2500)
  ]);
  return {
    hasGit: true,
    repo,
    remote: remote.stdout,
    branch: branch.stdout || "detached",
    localDate: localDate.stdout,
    dirty: Boolean(status.stdout),
    changedFiles: status.stdout ? status.stdout.split("\n").length : 0
  };
}

async function mapLimit(items, limit, worker) {
  const results = [];
  let index = 0;
  async function run() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

async function listSessionFiles(dir, depth = 0) {
  if (!existsSync(dir) || depth > 5) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await listSessionFiles(full, depth + 1)));
    if (entry.isFile() && entry.name.endsWith(".jsonl")) files.push(full);
  }
  return files;
}

async function readTail(file, maxBytes = 450_000) {
  const info = await stat(file);
  const length = Math.min(info.size, maxBytes);
  const handle = await open(file, "r");
  try {
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, Math.max(0, info.size - length));
    return { text: extractUserText(buffer.toString("utf8")), modifiedAt: info.mtime.toISOString() };
  } finally {
    await handle.close();
  }
}

async function readSessionSnapshot(file, maxBytes = 320_000) {
  const info = await stat(file);
  const handle = await open(file, "r");
  try {
    if (info.size <= maxBytes * 2) {
      const buffer = Buffer.alloc(info.size);
      await handle.read(buffer, 0, info.size, 0);
      return { jsonl: buffer.toString("utf8"), modifiedAt: info.mtime.toISOString() };
    }
    const head = Buffer.alloc(maxBytes);
    const tail = Buffer.alloc(maxBytes);
    await Promise.all([
      handle.read(head, 0, maxBytes, 0),
      handle.read(tail, 0, maxBytes, info.size - maxBytes)
    ]);
    return {
      jsonl: `${head.toString("utf8")}\n${tail.toString("utf8").replace(/^[^\n]*\n/, "")}`,
      modifiedAt: info.mtime.toISOString()
    };
  } finally {
    await handle.close();
  }
}

function extractUserText(jsonl) {
  const texts = [];
  for (const line of jsonl.split("\n")) {
    if (!line.trim()) continue;
    try {
      const item = JSON.parse(line);
      const payload = item.payload || {};
      if (item.type === "response_item" && payload.type === "message" && payload.role === "user") {
        for (const part of payload.content || []) {
          if (["input_text", "text"].includes(part.type) && part.text) texts.push(part.text);
        }
      }
      if (item.type === "event_msg" && payload.type === "user_message") {
        if (typeof payload.message === "string") texts.push(payload.message);
        if (Array.isArray(payload.message)) {
          for (const part of payload.message) if (part?.text) texts.push(part.text);
        }
      }
    } catch {
      // A bounded tail can start mid-line; malformed fragments are intentionally ignored.
    }
  }
  return texts.join("\n");
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function buildUsageIndex(skillNames) {
  const aliases = new Map();
  for (const name of new Set(skillNames)) {
    const canonical = name.toLowerCase();
    for (const alias of new Set([canonical, canonical.replaceAll("-", " ")])) {
      if (alias.length < 3) continue;
      if (!aliases.has(alias)) aliases.set(alias, []);
      aliases.get(alias).push(canonical);
    }
  }

  const alternatives = [...aliases.keys()].sort((a, b) => b.length - a.length).map(escapeRegex);
  if (!alternatives.length) return new Map();
  const matcher = new RegExp(`(^|[^a-z0-9_-])(${alternatives.join("|")})(?=$|[^a-z0-9_-])`, "gim");
  const files = (await Promise.all(SESSION_ROOTS.map((root) => listSessionFiles(root)))).flat();
  const withStats = await mapLimit(files, 20, async (file) => ({ file, info: await stat(file) }));
  const recent = withStats.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs).slice(0, 240);
  const usage = new Map();

  for (const entry of recent) {
    const { text, modifiedAt } = await readTail(entry.file);
    const sessionHits = new Set();
    for (const match of text.matchAll(matcher)) {
      const alias = match[2].toLowerCase();
      for (const name of aliases.get(alias) || []) sessionHits.add(name);
    }
    for (const name of sessionHits) {
      const current = usage.get(name) || { lastUsedAt: null, sessionCount: 0 };
      current.sessionCount += 1;
      if (!current.lastUsedAt || modifiedAt > current.lastUsedAt) current.lastUsedAt = modifiedAt;
      usage.set(name, current);
    }
  }
  return usage;
}

async function buildConversationIndex() {
  const files = (await Promise.all(SESSION_ROOTS.map((root) => listSessionFiles(root)))).flat();
  const withStats = await mapLimit(files, 20, async (file) => ({ file, info: await stat(file) }));
  const recent = withStats.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs).slice(0, 320);
  const records = await mapLimit(recent, 12, async ({ file }) => {
    const { jsonl, modifiedAt } = await readSessionSnapshot(file);
    return extractSessionRecord(jsonl, modifiedAt, file);
  });
  const byId = new Map();
  for (const record of records.filter(Boolean)) {
    const existing = byId.get(record.id);
    if (!existing || record.updatedAt > existing.updatedAt) byId.set(record.id, record);
  }
  return [...byId.values()].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

async function loadRawSkills() {
  const files = (await Promise.all(ROOTS.map((root) => findSkillFiles(root)))).flat();
  const raw = [];
  for (const file of files) {
    const content = await readFileWithRetry(file, "utf8");
    const { data, body } = parseFrontmatter(content);
    const dir = path.dirname(file);
    raw.push({
      name: data.name || path.basename(dir),
      description: data.description || body.split(/\r?\n/).find((line) => line.trim()) || "",
      path: dir,
      sourceRoot: ROOTS.find((root) => dir === root || isInside(dir, root)) || "",
      workflow: extractWorkflow(body),
      body,
      modifiedAt: (await stat(file)).mtime.toISOString()
    });
  }
  return raw;
}

async function enrichAssets(workspace, activity, now) {
  return Promise.all(
    workspace.assets.map(async (asset) => {
      let meta = { exists: Boolean(asset.url), modifiedAt: null };
      if (asset.path) {
        try {
          const info = await stat(asset.path);
          meta = { exists: true, modifiedAt: info.mtime.toISOString() };
        } catch {
          meta = { exists: false, modifiedAt: null };
        }
      }
      const localActivity = activity.assets?.[asset.id] || {};
      return {
        ...asset,
        ...meta,
        lastOpenedAt: localActivity.lastOpenedAt || null,
        state: computeAssetState(asset, localActivity, now, meta)
      };
    })
  );
}

async function enrichVibeProjects(workspace, activity) {
  return Promise.all(
    (workspace.vibeProjects || []).map(async (project) => {
      let meta = { exists: Boolean(project.url), modifiedAt: null };
      if (project.path) {
        try {
          const info = await stat(project.path);
          meta = { exists: true, modifiedAt: info.mtime.toISOString() };
        } catch {
          meta = { exists: false, modifiedAt: null };
        }
      }
      return {
        ...project,
        ...meta,
        previewUrl: resolveVibePreview(project) ? `/vibe-preview/${encodeURIComponent(project.id)}/` : null,
        status: project.status || "usable",
        lastOpenedAt: activity.vibeProjects?.[project.id]?.lastOpenedAt || null
      };
    })
  );
}

function resolveVibePreview(project) {
  if (!project?.path || !existsSync(project.path)) return null;
  const target = path.resolve(project.path);
  if (path.extname(target).toLowerCase() === ".html") {
    return { root: path.dirname(target), entry: path.basename(target) };
  }
  const candidates = [project.previewEntry, "dist/index.html", "index.html"].filter(Boolean);
  for (const entry of candidates) {
    const file = path.resolve(target, entry);
    if ((file === target || isInside(file, target)) && existsSync(file)) {
      return { root: path.dirname(file), entry: path.basename(file) };
    }
  }
  return null;
}

async function scanDashboard() {
  const now = new Date();
  const [workspace, activity, rawSkills, chineseDescriptions, resourceCatalog, resourceState] = await Promise.all([
    readJson(WORKSPACE_FILE, { workflows: [], assets: [], skillOverrides: {} }),
    readJson(ACTIVITY_FILE, { assets: {}, archives: [] }),
    loadRawSkills(),
    readJson(DESCRIPTION_ZH_FILE, {}),
    readJson(WEB_RESOURCES_FILE, []),
    readJson(RESOURCE_STATE_FILE, { visits: {}, removedIds: [] })
  ]);
  const allNames = rawSkills.map((skill) => skill.name);
  const [usage, conversationThreads] = await Promise.all([
    buildUsageIndex(allNames),
    buildConversationIndex()
  ]);
  const starredPaths = new Set(workspace.starredSkills || []);
  const skills = await mapLimit(rawSkills, 10, async (skill) => {
    const use = usage.get(skill.name.toLowerCase()) || { lastUsedAt: null, sessionCount: 0 };
    const override = workspace.skillOverrides?.[skill.name] || {};
    return {
      ...skill,
      body: undefined,
      descriptionZh: conciseChineseDescription(
        chineseDescriptions[skill.name]
          || (/[\u3400-\u9fff]/.test(skill.description)
            ? skill.description
            : `用于处理 ${skill.name} 相关任务；建议打开 Skill 查看完整说明。`)
      ),
      references: extractReferences(skill.body, allNames, skill.name),
      lastUsedAt: use.lastUsedAt,
      sessionCount: use.sessionCount,
      starred: starredPaths.has(skill.path),
      lifecycle: classifySkillLifecycle(use.lastUsedAt, now, override),
      workflowId: pickWorkflow(skill, workspace.workflows, override),
      categoryId: pickSkillCategory(skill, workspace.skillCategories || [], override),
      git: await gitInfo(skill.path)
    };
  });
  skills.sort((a, b) => a.name.localeCompare(b.name));

  const duplicateGroups = findDuplicateGroups(skills).map((group) => ({
    ...group,
    skills: group.skills.map((skill) => ({ name: skill.name, path: skill.path }))
  }));
  const duplicatePaths = new Set(duplicateGroups.flatMap((group) => group.skills.map((skill) => skill.path)));
  for (const skill of skills) skill.isDuplicateCandidate = duplicatePaths.has(skill.path);

  const assets = await enrichAssets(workspace, activity, now);
  const vibeProjects = await enrichVibeProjects(workspace, activity);
  const titledThreads = conversationThreads.map((thread) => ({
    ...thread,
    title: workspace.threadTitles?.[thread.id] || workspace.codexThreadTitles?.[thread.id] || thread.title
  }));
  const workflowConversations = enrichWorkflowsWithThreads(workspace.workflows, titledThreads, now);
  const workflows = workflowConversations.map((workflow) => ({
    ...workflow,
    skills: skills.filter((skill) => skill.workflowId === workflow.id).length,
    assets: assets.filter((asset) => asset.workflowId === workflow.id).length,
    attention: assets.filter((asset) => asset.workflowId === workflow.id && asset.state.actionable).length
  }));
  const archiveCandidates = skills.filter((skill) => skill.lifecycle.id === "archive");
  const unobservedSkills = skills.filter((skill) => skill.lifecycle.id === "unobserved");
  const attentionAssets = assets.filter((asset) => asset.state.actionable);
  const webResources = mergeResourceState(resourceCatalog, resourceState);

  cache = {
    scannedAt: now.toISOString(),
    environment: {
      agent: {
        id: ENVIRONMENT.agent?.id || "other",
        displayName: ENVIRONMENT.agent?.displayName || "AI Agent",
        applicationName: ENVIRONMENT.agent?.applicationName || "",
        openMode: ENVIRONMENT.agent?.openMode || "copy-prompt"
      }
    },
    rules: { activeDays: 30, lowFrequencyDays: 90, cleanupDays: CLEANUP_AFTER_DAYS, archiveRetentionDays: null },
    summary: {
      workflows: workflows.length,
      vibeProjects: vibeProjects.length,
      starredSkills: skills.filter((skill) => skill.starred).length,
      activeSkills: skills.filter((skill) => ["active", "core"].includes(skill.lifecycle.id)).length,
      lowFrequencySkills: skills.filter((skill) => skill.lifecycle.id === "low").length,
      archiveCandidates: archiveCandidates.length,
      unobservedSkills: unobservedSkills.length,
      durableAssets: assets.filter((asset) => asset.longTerm).length,
      attentionAssets: attentionAssets.length,
      duplicateGroups: duplicateGroups.length,
      webResources: webResources.length
    },
    workflows,
    skillCategories: (workspace.skillCategories || []).map((category) => ({
      ...category,
      count: skills.filter((skill) => skill.categoryId === category.id).length
    })),
    assets,
    vibeProjects,
    webResources,
    resourceCategories: resourceCategoryCounts(webResources),
    skills,
    duplicateGroups,
    inbox: {
      assets: attentionAssets,
      skills: archiveCandidates,
      unobservedSkills,
      duplicates: duplicateGroups
    },
    archives: (activity.archives || []).filter((item) => !item.restoredAt)
  };
  return cache;
}

async function updateResourceState(resourceId, action) {
  const id = String(resourceId || "").trim();
  const catalog = await readJson(WEB_RESOURCES_FILE, []);
  if (!catalog.some((resource) => resource.id === id)) throw new Error("找不到这个网页收藏，请刷新后重试。");
  const state = await readJson(RESOURCE_STATE_FILE, { visits: {}, removedIds: [] });
  state.visits ||= {};
  state.removedIds ||= [];
  if (action === "visit") {
    state.visits[id] = { ...(state.visits[id] || {}), lastVisitedAt: new Date().toISOString() };
  } else if (action === "remove" && !state.removedIds.includes(id)) {
    state.removedIds.push(id);
  }
  await writeJson(RESOURCE_STATE_FILE, state);
  cache = null;
  return { ok: true, id, dashboard: await scanDashboard() };
}

async function ensureCache(force = false) {
  if (force || !cache) return scanDashboard();
  return cache;
}

async function openTarget(payload) {
  const dashboard = await ensureCache();
  const asset = dashboard.assets.find((item) => item.id === payload.id);
  const vibeProject = dashboard.vibeProjects.find((item) => item.id === payload.vibeProjectId);
  const skill = dashboard.skills.find((item) => item.path === payload.path);
  const target = asset ? asset.path || asset.url : vibeProject ? vibeProject.path || vibeProject.url : skill?.path;
  if (!target) throw new Error("这个入口还没有配置路径或网址。");
  if (asset?.path && !existsSync(asset.path)) throw new Error("本地路径已失效。");
  if (vibeProject?.path && !existsSync(vibeProject.path)) throw new Error("Vibecoding 项目路径已失效。");
  const child = spawn("open", [target], { detached: true, stdio: "ignore" });
  child.unref();
  if (asset) {
    const activity = await readJson(ACTIVITY_FILE, { assets: {}, archives: [] });
    activity.assets ||= {};
    activity.assets[asset.id] = { ...(activity.assets[asset.id] || {}), lastOpenedAt: new Date().toISOString() };
    await writeJson(ACTIVITY_FILE, activity);
    cache = null;
  }
  if (vibeProject) {
    const activity = await readJson(ACTIVITY_FILE, { assets: {}, vibeProjects: {}, archives: [] });
    activity.vibeProjects ||= {};
    activity.vibeProjects[vibeProject.id] = { ...(activity.vibeProjects[vibeProject.id] || {}), lastOpenedAt: new Date().toISOString() };
    await writeJson(ACTIVITY_FILE, activity);
    cache = null;
  }
  return { ok: true, target };
}

function findIndexedThread(dashboard, id) {
  for (const workflow of dashboard.workflows) {
    if (workflow.latestThread?.id === id) return workflow.latestThread;
    for (const stage of workflow.stages || []) if (stage.latestThread?.id === id) return stage.latestThread;
    for (const slot of workflow.fixedWindows || []) if (slot.thread?.id === id) return slot.thread;
  }
  return null;
}

function openUrl(target) {
  const command = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  const child = spawn(command, [target], { detached: true, stdio: "ignore" });
  child.unref();
}

function openApprovedAgentApplication() {
  const applicationName = String(ENVIRONMENT.agent?.applicationName || "").trim();
  if (ENVIRONMENT.agent?.openMode !== "open-app-and-copy" || !applicationName || process.platform !== "darwin") return false;
  const child = spawn("open", ["-a", applicationName], { detached: true, stdio: "ignore" });
  child.unref();
  return true;
}

async function openAgentThread(payload) {
  const id = String(payload.threadId || "").trim();
  if (!id || id.length > 240) throw new Error("Agent conversation ID is invalid.");
  const dashboard = await ensureCache();
  const thread = findIndexedThread(dashboard, id);
  if (!thread) throw new Error("这个对话不在当前工作流索引中，请先刷新面板。");
  if (ENVIRONMENT.agent?.openMode === "disabled") throw new Error("当前环境已关闭 Agent 对话跳转。");
  const target = buildAgentThreadTarget(ENVIRONMENT.agent, thread);
  if (target) {
    openUrl(target);
    return { ok: true, action: "opened-link", target, agent: ENVIRONMENT.agent?.displayName || "AI Agent" };
  }
  if (ENVIRONMENT.agent?.copyPromptFallback === false) throw new Error("当前 Agent 没有可用的对话跳转方式。");
  return {
    ok: true,
    action: "copy-prompt",
    prompt: threadPrompt(thread),
    applicationOpened: openApprovedAgentApplication(),
    agent: ENVIRONMENT.agent?.displayName || "AI Agent"
  };
}

async function openAgentSkillThread(payload) {
  const dashboard = await ensureCache();
  const resolved = path.resolve(String(payload.path || ""));
  const skill = dashboard.skills.find((item) => path.resolve(item.path) === resolved);
  if (!skill) throw new Error("找不到这个 Skill，请先刷新工作台。");
  if (ENVIRONMENT.agent?.openMode === "disabled") throw new Error("当前环境已关闭 Agent 新对话入口。");
  const prompt = ENVIRONMENT.agent?.id === "codex" ? `$${skill.name} ` : skillPrompt(skill.name);
  const target = buildAgentNewConversationTarget(ENVIRONMENT.agent, prompt);
  if (target) {
    openUrl(target);
    return { ok: true, action: "opened-link", target, skill: skill.name, agent: ENVIRONMENT.agent?.displayName || "AI Agent" };
  }
  if (ENVIRONMENT.agent?.copyPromptFallback === false) throw new Error("当前 Agent 没有可用的新对话跳转方式。");
  return {
    ok: true,
    action: "copy-prompt",
    prompt,
    applicationOpened: openApprovedAgentApplication(),
    skill: skill.name,
    agent: ENVIRONMENT.agent?.displayName || "AI Agent"
  };
}

async function openNotebookCodex(payload) {
  if (ENVIRONMENT.agent?.openMode === "disabled") throw new Error("当前环境已关闭 Agent 新对话入口。");
  const prompt = String(payload.prompt || "").trim().slice(0, 4000) || "继续整理我的山间异闻手记。";
  const target = buildAgentNewConversationTarget(ENVIRONMENT.agent, prompt);
  if (target) {
    openUrl(target);
    return { ok: true, action: "opened-link", target, agent: ENVIRONMENT.agent?.displayName || "AI Agent" };
  }
  if (ENVIRONMENT.agent?.copyPromptFallback === false) throw new Error("当前 Agent 没有可用的新对话入口。");
  return {
    ok: true,
    action: "copy-prompt",
    prompt,
    applicationOpened: openApprovedAgentApplication(),
    agent: ENVIRONMENT.agent?.displayName || "AI Agent"
  };
}

async function archivePreview(skillPath) {
  const dashboard = await ensureCache();
  const resolved = path.resolve(skillPath || "");
  const skill = dashboard.skills.find((item) => item.path === resolved);
  if (!skill) throw new Error("找不到这个 Skill。");
  if (isSkillProtected(skill)) {
    throw new Error(skill.starred ? "已标星 Skill 受永久保留保护，请先手动取消星标。" : "核心 Skill 受保护，不能归档。");
  }
  if (!ROOTS.some((root) => isInside(resolved, root))) throw new Error("Skill 不在可管理的根目录内。");
  return {
    name: skill.name,
    path: skill.path,
    lifecycle: skill.lifecycle,
    lastUsedAt: skill.lastUsedAt,
    sessionCount: skill.sessionCount,
    workflowId: skill.workflowId,
    references: skill.references,
    confirmation: skill.name,
    destinationRoot: ARCHIVE_ROOT,
    reversible: true
  };
}

async function archiveSkill(payload) {
  const preview = await archivePreview(payload.path);
  if (payload.confirmation !== preview.confirmation) throw new Error("确认文字不匹配，未归档。");
  const activity = await readJson(ACTIVITY_FILE, { assets: {}, archives: [] });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const archivePath = path.join(ARCHIVE_ROOT, stamp.slice(0, 10), `${path.basename(preview.path)}-${stamp}`);
  await mkdir(path.dirname(archivePath), { recursive: true });
  await rename(preview.path, archivePath);
  const record = {
    id: `${Date.now()}-${path.basename(preview.path)}`,
    name: preview.name,
    originalPath: preview.path,
    archivePath,
    archivedAt: new Date().toISOString()
  };
  activity.archives ||= [];
  activity.archives.unshift(record);
  await writeJson(ACTIVITY_FILE, activity);
  cache = null;
  return { ok: true, record, dashboard: await scanDashboard() };
}

async function restoreSkill(id) {
  const activity = await readJson(ACTIVITY_FILE, { assets: {}, archives: [] });
  const record = (activity.archives || []).find((item) => item.id === id && !item.restoredAt);
  if (!record) throw new Error("找不到可恢复的归档记录。");
  if (existsSync(record.originalPath)) throw new Error("原路径已存在，为避免覆盖已停止恢复。");
  await mkdir(path.dirname(record.originalPath), { recursive: true });
  await rename(record.archivePath, record.originalPath);
  record.restoredAt = new Date().toISOString();
  await writeJson(ACTIVITY_FILE, activity);
  cache = null;
  return { ok: true, record, dashboard: await scanDashboard() };
}

async function deletionPreview(paths) {
  const selectedPaths = [...new Set(Array.isArray(paths) ? paths.map((item) => path.resolve(String(item))) : [])];
  if (!selectedPaths.length) throw new Error("请先选择至少一个 Skill。");
  if (selectedPaths.length > 200) throw new Error("一次最多删除 200 个 Skill。");
  const dashboard = await ensureCache(true);
  const selected = [];
  const skipped = [];
  for (const selectedPath of selectedPaths) {
    const skill = dashboard.skills.find((item) => item.path === selectedPath);
    if (!skill) {
      skipped.push({ path: selectedPath, name: path.basename(selectedPath), reason: "已不存在" });
      continue;
    }
    if (isSkillProtected(skill)) {
      skipped.push({ path: selectedPath, name: skill.name, reason: skill.starred ? "已标星，永久保留" : "核心 Skill 受保护" });
      continue;
    }
    if (!ROOTS.some((root) => isInside(skill.path, root))) {
      skipped.push({ path: selectedPath, name: skill.name, reason: "不在可管理目录内" });
      continue;
    }
    selected.push(skill);
  }
  if (!selected.length && skipped.some((item) => item.reason === "已标星，永久保留")) {
    throw new Error("所选 Skill 已标星，受永久保留保护，不能删除。");
  }
  if (!selected.length) throw new Error("所选 Skill 都已不存在或状态已经变化，请重新选择。");
  return {
    requestedCount: selectedPaths.length,
    count: selected.length,
    confirmation: `DELETE ${selected.length}`,
    skills: selected.map((skill) => ({ name: skill.name, path: skill.path, description: skill.description })),
    skipped
  };
}

function isCleanupCandidate(skill) {
  return !isSkillProtected(skill);
}

async function cleanupSelection() {
  const saved = await readJson(CLEANUP_SELECTION_FILE, { selectedAt: null, skills: [] });
  const dashboard = await ensureCache();
  const eligibleByPath = new Map(dashboard.skills.filter(isCleanupCandidate).map((skill) => [skill.path, skill]));
  const skills = (saved.skills || [])
    .map((item) => eligibleByPath.get(item.path))
    .filter(Boolean)
    .map((skill) => ({
      name: skill.name,
      path: skill.path,
      description: skill.descriptionZh || skill.description,
      daysSinceUse: skill.lifecycle.days
    }));
  if (skills.length !== (saved.skills || []).length) {
    await writeJson(CLEANUP_SELECTION_FILE, { selectedAt: skills.length ? saved.selectedAt : null, skills });
  }
  return { selectedAt: saved.selectedAt || null, count: skills.length, skills };
}

async function saveCleanupSelection(paths) {
  const selectedPaths = [...new Set(Array.isArray(paths) ? paths.map((item) => path.resolve(String(item))) : [])];
  if (selectedPaths.length > 200) throw new Error("一次最多选择 200 个 Skill。");
  const dashboard = await ensureCache(true);
  const eligibleByPath = new Map(dashboard.skills.filter(isCleanupCandidate).map((skill) => [skill.path, skill]));
  const skills = selectedPaths
    .map((selectedPath) => eligibleByPath.get(selectedPath))
    .filter(Boolean)
    .map((skill) => ({
      name: skill.name,
      path: skill.path,
      description: skill.descriptionZh || skill.description,
      daysSinceUse: skill.lifecycle.days
    }));
  const skipped = selectedPaths.filter((selectedPath) => !eligibleByPath.has(selectedPath));
  const selection = { selectedAt: skills.length ? new Date().toISOString() : null, skills };
  await writeJson(CLEANUP_SELECTION_FILE, selection);
  return { ...selection, count: skills.length, skipped };
}

async function deleteSkillsPermanently(payload) {
  const preview = await deletionPreview(payload.paths);
  if (payload.confirmation !== preview.confirmation) throw new Error("删除确认已失效，请重新检查所选 Skill。");
  for (const skill of preview.skills) await rm(skill.path, { recursive: true, force: false });

  const workspace = await readJson(WORKSPACE_FILE, { workflows: [], assets: [], skillOverrides: {} });
  const remainingNames = new Set((await loadRawSkills()).map((skill) => skill.name));
  const deletedPaths = new Set(preview.skills.map((skill) => skill.path));
  let workspaceChanged = false;
  for (const name of Object.keys(workspace.skillOverrides || {})) {
    if (remainingNames.has(name)) continue;
    delete workspace.skillOverrides[name];
    workspaceChanged = true;
  }
  const remainingStars = (workspace.starredSkills || []).filter((skillPath) => !deletedPaths.has(skillPath));
  if (remainingStars.length !== (workspace.starredSkills || []).length) {
    workspace.starredSkills = remainingStars;
    workspaceChanged = true;
  }
  if (workspaceChanged) await writeJson(WORKSPACE_FILE, workspace);
  cache = null;
  return {
    ok: true,
    deleted: preview.skills.map((skill) => ({ name: skill.name, path: skill.path })),
    dashboard: await scanDashboard()
  };
}

async function setSkillStar(payload) {
  const dashboard = await ensureCache(true);
  const resolved = path.resolve(String(payload.path || ""));
  const skill = dashboard.skills.find((item) => item.path === resolved);
  if (!skill) throw new Error("找不到这个 Skill，请刷新后重试。");
  if (!ROOTS.some((root) => isInside(resolved, root))) throw new Error("Skill 不在可管理的根目录内。");
  const workspace = await readJson(WORKSPACE_FILE, { workflows: [], assets: [], skillOverrides: {}, starredSkills: [] });
  const stars = new Set(workspace.starredSkills || []);
  if (payload.starred === false) stars.delete(resolved);
  else stars.add(resolved);
  workspace.starredSkills = [...stars].sort((a, b) => a.localeCompare(b));
  await writeJson(WORKSPACE_FILE, workspace);
  cache = null;
  return { ok: true, path: resolved, starred: stars.has(resolved), dashboard: await scanDashboard() };
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requested = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const file = path.normalize(path.join(PUBLIC_DIR, requested));
  if (!(file === PUBLIC_DIR || isInside(file, PUBLIC_DIR))) return sendText(res, 403, "Forbidden");
  if (!existsSync(file)) return sendText(res, 404, "Not found");
  const extension = path.extname(file).toLowerCase();
  const type = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml"
  }[extension] || "application/octet-stream";
  let body = await readFileWithRetry(file);
  if (file === path.join(PUBLIC_DIR, "index.html")) {
    body = Buffer.from(body.toString("utf8").replaceAll("__SITE_ORIGIN__", url.origin));
  }
  res.writeHead(200, { "content-type": type, "content-length": body.length, "cache-control": "no-cache" });
  res.end(body);
}

async function serveVibePreview(req, res, url) {
  const match = url.pathname.match(/^\/vibe-preview\/([^/]+)(?:\/(.*))?$/);
  if (!match) return false;
  const dashboard = await ensureCache();
  const project = dashboard.vibeProjects.find((item) => item.id === decodeURIComponent(match[1]));
  const preview = resolveVibePreview(project);
  if (!preview) return sendText(res, 404, "这个项目暂时没有可预览的 HTML。"), true;

  const requested = decodeURIComponent(match[2] || preview.entry);
  const file = path.resolve(preview.root, requested);
  if (!(file === preview.root || isInside(file, preview.root))) return sendText(res, 403, "Forbidden"), true;
  if (!existsSync(file)) return sendText(res, 404, "Preview asset not found"), true;

  const extension = path.extname(file).toLowerCase();
  const mime = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".mp4": "video/mp4",
    ".wasm": "application/wasm",
    ".woff": "font/woff",
    ".woff2": "font/woff2"
  }[extension] || "application/octet-stream";
  let body = await readFileWithRetry(file);
  if ([".html", ".css", ".js", ".mjs"].includes(extension)) {
    const prefix = `/vibe-preview/${encodeURIComponent(project.id)}/`;
    let text = body.toString("utf8");
    text = text.replace(/(["'(=])\/(?:[A-Za-z0-9._-]+\/)?assets\//g, `$1${prefix}assets/`);
    if (extension === ".html") {
      text = text.replace(/(src|href)=(['"])\/(?!\/|vibe-preview\/)([^'"]+)\2/g, (_, attr, quote, value) => `${attr}=${quote}${prefix}${value}${quote}`);
    }
    body = Buffer.from(text);
  }
  res.writeHead(200, { "content-type": mime, "content-length": body.length, "cache-control": "no-cache" });
  res.end(body);
  return true;
}

const server = createServer(async (req, res) => {
  try {
    applySecurityHeaders(res);
    const url = new URL(req.url, `http://${req.headers.host}`);
    const requestRejection = validateApiRequest({
      method: req.method,
      pathname: url.pathname,
      headers: req.headers,
    });
    if (requestRejection) {
      return sendJson(res, requestRejection.status, { error: requestRejection.error });
    }
    if (await serveVibePreview(req, res, url)) return;
    if (url.pathname === "/api/site" && req.method === "GET") {
      return sendJson(res, 200, await publicSiteData());
    }
    const publicNoteMatch = url.pathname.match(/^\/api\/site\/notes\/([^/]+)$/);
    if (publicNoteMatch && req.method === "GET") {
      const note = await notebookStore.get(decodeURIComponent(publicNoteMatch[1]));
      if (!note.published || note.archived) return sendJson(res, 404, { error: "Published note not found" });
      return sendJson(res, 200, note);
    }
    if (url.pathname === "/api/notebook/overview" && req.method === "GET") {
      return sendJson(res, 200, await notebookStore.overview());
    }
    if (url.pathname === "/api/notebook/notes" && req.method === "GET") {
      return sendJson(res, 200, {
        notes: await notebookStore.list({
          query: url.searchParams.get("q") || "",
          domain: url.searchParams.get("domain") || "",
          tag: url.searchParams.get("tag") || "",
          favorite: url.searchParams.get("favorite") || "",
          published: url.searchParams.get("published") || "",
          archived: url.searchParams.get("archived") || ""
        })
      });
    }
    if (url.pathname === "/api/notebook/notes" && req.method === "POST") {
      return sendJson(res, 201, await notebookStore.create(await readRequestJson(req)));
    }
    if (url.pathname === "/api/notebook/quick" && req.method === "POST") {
      const payload = await readRequestJson(req);
      return sendJson(res, 201, await notebookStore.create({ ...payload, domain: "inbox" }));
    }
    if (url.pathname === "/api/notebook/codex" && req.method === "POST") {
      return sendJson(res, 200, await openNotebookCodex(await readRequestJson(req)));
    }
    if (url.pathname === "/api/notebook/attachments" && req.method === "POST") {
      return sendJson(res, 201, await notebookStore.saveAttachment(await readRequestJson(req)));
    }
    const attachmentMatch = url.pathname.match(/^\/api\/notebook\/attachments\/([^/]+)$/);
    if (attachmentMatch && req.method === "GET") {
      const attachment = await notebookStore.readAttachment(decodeURIComponent(attachmentMatch[1]));
      return sendBinary(res, 200, attachment.body, attachment.mime, attachment.fileName);
    }
    const noteMatch = url.pathname.match(/^\/api\/notebook\/notes\/([^/]+)(?:\/(duplicate|archive|restore|export))?$/);
    if (noteMatch) {
      const id = decodeURIComponent(noteMatch[1]);
      const action = noteMatch[2] || "";
      if (!action && req.method === "GET") return sendJson(res, 200, await notebookStore.get(id));
      if (!action && req.method === "PUT") return sendJson(res, 200, await notebookStore.update(id, await readRequestJson(req)));
      if (!action && req.method === "DELETE") {
        const payload = await readRequestJson(req);
        return sendJson(res, 200, await notebookStore.remove(id, payload.confirmation));
      }
      if (action === "duplicate" && req.method === "POST") return sendJson(res, 201, await notebookStore.duplicate(id));
      if (action === "archive" && req.method === "POST") return sendJson(res, 200, await notebookStore.archive(id));
      if (action === "restore" && req.method === "POST") return sendJson(res, 200, await notebookStore.restore(id));
      if (action === "export" && req.method === "POST") return sendJson(res, 200, await notebookStore.exportMarkdown(id));
    }
    if (url.pathname === "/api/dashboard" && req.method === "GET") {
      return sendJson(res, 200, await ensureCache(url.searchParams.get("refresh") === "1"));
    }
    if (url.pathname === "/api/skills" && req.method === "GET") {
      const dashboard = await ensureCache(url.searchParams.get("refresh") === "1");
      return sendJson(res, 200, { skills: dashboard.skills, scannedAt: dashboard.scannedAt });
    }
    if (url.pathname === "/api/open" && req.method === "POST") {
      return sendJson(res, 200, await openTarget(await readRequestJson(req)));
    }
    if (["/api/agent/open", "/api/codex/open"].includes(url.pathname) && req.method === "POST") {
      return sendJson(res, 200, await openAgentThread(await readRequestJson(req)));
    }
    if (["/api/agent/new-with-skill", "/api/codex/new-with-skill"].includes(url.pathname) && req.method === "POST") {
      return sendJson(res, 200, await openAgentSkillThread(await readRequestJson(req)));
    }
    if (url.pathname === "/api/archive/preview" && req.method === "POST") {
      const payload = await readRequestJson(req);
      return sendJson(res, 200, await archivePreview(payload.path));
    }
    if (url.pathname === "/api/archive" && req.method === "POST") {
      return sendJson(res, 200, await archiveSkill(await readRequestJson(req)));
    }
    if (url.pathname === "/api/restore" && req.method === "POST") {
      const payload = await readRequestJson(req);
      return sendJson(res, 200, await restoreSkill(payload.id));
    }
    if (url.pathname === "/api/skills/delete/preview" && req.method === "POST") {
      const payload = await readRequestJson(req);
      return sendJson(res, 200, await deletionPreview(payload.paths));
    }
    if (url.pathname === "/api/skills/delete" && req.method === "POST") {
      return sendJson(res, 200, await deleteSkillsPermanently(await readRequestJson(req)));
    }
    if (url.pathname === "/api/cleanup-selection" && req.method === "GET") {
      return sendJson(res, 200, await cleanupSelection());
    }
    if (url.pathname === "/api/cleanup-selection" && req.method === "POST") {
      const payload = await readRequestJson(req);
      return sendJson(res, 200, await saveCleanupSelection(payload.paths));
    }
    if (url.pathname === "/api/skills/star" && req.method === "POST") {
      return sendJson(res, 200, await setSkillStar(await readRequestJson(req)));
    }
    if (url.pathname === "/api/resources/visit" && req.method === "POST") {
      const payload = await readRequestJson(req);
      return sendJson(res, 200, await updateResourceState(payload.id, "visit"));
    }
    if (url.pathname === "/api/resources/remove" && req.method === "POST") {
      const payload = await readRequestJson(req);
      return sendJson(res, 200, await updateResourceState(payload.id, "remove"));
    }
    return await serveStatic(req, res);
  } catch (error) {
    return sendJson(res, 400, { error: error.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`New的笔记: http://${HOST}:${PORT}`);
  console.log(`Skill roots: ${ROOTS.join(", ")}`);
});
