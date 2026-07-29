#!/usr/bin/env node
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(SCRIPT_DIR, "..");
const home = os.homedir();
const args = process.argv.slice(2);
const outputIndex = args.indexOf("--output");
const outputDir = path.resolve(outputIndex >= 0 ? args[outputIndex + 1] : path.join(APP_DIR, "onboarding"));
const configIndex = args.indexOf("--config");
const configFile = configIndex >= 0 && args[configIndex + 1] ? path.resolve(expandHome(args[configIndex + 1])) : null;
let environment = null;
if (configFile) {
  if (!existsSync(configFile)) throw new Error(`Environment configuration not found: ${configFile}`);
  environment = JSON.parse(await readFile(configFile, "utf8"));
  if (environment.approvedByUser !== true) throw new Error("Refusing to scan: environment configuration must contain approvedByUser=true.");
  if (!environment.agent?.id || !["deep-link", "open-app-and-copy", "copy-prompt", "disabled"].includes(environment.agent?.openMode)) {
    throw new Error("Refusing to scan: environment Agent configuration is incomplete.");
  }
}
const warnings = [];
const explicitRoots = args.flatMap((arg, index) => arg === "--root" && args[index + 1] ? [path.resolve(expandHome(args[index + 1]))] : []);
const defaultRoots = ["Projects", "Documents", "Desktop"].map((name) => path.join(home, name)).filter(existsSync);
const configuredRoots = configuredPaths([
  ...(environment?.scan?.projectRoots || []),
  ...(environment?.scan?.knowledgeRoots || [])
]);
const roots = [...new Set(explicitRoots.length ? explicitRoots : environment ? configuredRoots : defaultRoots)];
const skillRoots = environment ? configuredPaths(environment.scan?.skillRoots) : configuredPaths(["~/.codex/skills", "~/.agents/skills"]);
const sessionRoots = environment ? configuredPaths(environment.scan?.sessionRoots) : configuredPaths(["~/.codex/sessions", "~/.codex/archived_sessions"]);
const bookmarkFiles = environment ? configuredPaths(environment.scan?.bookmarkFiles, { files: true }) : [];
const agent = {
  id: cleanText(environment?.agent?.id || "codex", 40),
  displayName: cleanText(environment?.agent?.displayName || "Codex", 80),
  applicationName: cleanText(environment?.agent?.applicationName || "Codex", 100),
  openMode: cleanText(environment?.agent?.openMode || "deep-link", 40)
};
for (const configured of environment ? [
  ...(environment.scan?.projectRoots || []),
  ...(environment.scan?.knowledgeRoots || []),
  ...(environment.scan?.skillRoots || []),
  ...(environment.scan?.sessionRoots || []),
  ...(environment.scan?.bookmarkFiles || [])
] : []) {
  const resolved = path.resolve(expandHome(String(configured || "")));
  if (configured && !existsSync(resolved)) warnings.push(`Approved path is currently unavailable: ${resolved}`);
}
const MAX_DEPTH = 4;
const MAX_ENTRIES_PER_ROOT = 5000;
const EXCLUDED_NAMES = new Set([
  ".git", ".svn", ".hg", "node_modules", "vendor", "dist", "build", ".next", ".cache",
  ".Trash", "Library", "Applications", "coverage", "Pods", "DerivedData", "__pycache__"
]);
const BLOCKED_FILE = /(^|\/)(\.env(?:\.|$)|id_rsa|id_ed25519|credentials|cookies?|login data|keychain|.*\.(?:pem|p12|key))$/i;

function expandHome(value) {
  return value.replace(/^~(?=$|\/)/, home);
}

function configuredPaths(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => path.resolve(expandHome(value.trim()))))];
}

function cleanText(value, limit = 180) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
}

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  return Object.fromEntries(match[1].split(/\r?\n/).flatMap((line) => {
    const pair = line.match(/^([A-Za-z0-9_-]+):\s*(.+)$/);
    return pair ? [[pair[1], pair[2].replace(/^['"]|['"]$/g, "").trim()]] : [];
  }));
}

async function safeRead(file, maxBytes = 160_000) {
  if (BLOCKED_FILE.test(file)) return "";
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size > maxBytes) return "";
    return await readFile(file, "utf8");
  } catch {
    return "";
  }
}

async function gitRemoteFromConfig(projectDir) {
  const config = await safeRead(path.join(projectDir, ".git", "config"), 80_000);
  return config.match(/\[remote "origin"\][\s\S]*?url\s*=\s*(.+)/)?.[1]?.trim() || "";
}

async function describeProject(dir, files, directories) {
  const packageText = files.has("package.json") ? await safeRead(path.join(dir, "package.json"), 200_000) : "";
  let pkg = {};
  try { pkg = packageText ? JSON.parse(packageText) : {}; } catch { /* malformed manifests stay metadata-only */ }
  const technologies = [];
  const dependencies = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  for (const [needle, label] of [["react", "React"], ["vue", "Vue"], ["next", "Next.js"], ["vite", "Vite"], ["typescript", "TypeScript"], ["tailwindcss", "Tailwind CSS"]]) {
    if (dependencies[needle]) technologies.push(label);
  }
  if (files.has("index.html")) technologies.push("HTML");
  if (files.has("pyproject.toml") || files.has("requirements.txt")) technologies.push("Python");
  if (files.has("Cargo.toml")) technologies.push("Rust");
  const info = await stat(dir).catch(() => null);
  return {
    name: cleanText(pkg.name || path.basename(dir), 100),
    path: dir,
    kind: directories.has(".obsidian") ? "knowledge-vault" : files.has("package.json") || files.has("index.html") ? "web-project" : "code-project",
    version: cleanText(pkg.version || "", 40),
    description: cleanText(pkg.description || ""),
    homepage: cleanText(typeof pkg.homepage === "string" ? pkg.homepage : "", 300),
    gitRemote: await gitRemoteFromConfig(dir),
    technologies: [...new Set(technologies)],
    modifiedAt: info?.mtime?.toISOString() || null
  };
}

async function scanProjects(root) {
  const projects = [];
  let seen = 0;
  async function walk(dir, depth) {
    if (depth > MAX_DEPTH || seen >= MAX_ENTRIES_PER_ROOT) return;
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); }
    catch (error) { warnings.push(`Cannot read ${dir}: ${error.code || error.message}`); return; }
    seen += entries.length;
    const files = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
    const directories = new Set(entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name));
    const isProject = directories.has(".git") || directories.has(".obsidian") || files.has("package.json") || files.has("pyproject.toml") || files.has("Cargo.toml") || (files.has("index.html") && depth > 0);
    if (isProject) {
      projects.push(await describeProject(dir, files, directories));
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || EXCLUDED_NAMES.has(entry.name) || entry.name.startsWith(".")) continue;
      await walk(path.join(dir, entry.name), depth + 1);
      if (seen >= MAX_ENTRIES_PER_ROOT) break;
    }
  }
  await walk(root, 0);
  if (seen >= MAX_ENTRIES_PER_ROOT) warnings.push(`Stopped scanning ${root} after ${MAX_ENTRIES_PER_ROOT} entries.`);
  return projects;
}

async function scanSkills() {
  const skills = [];
  async function walk(dir, root, depth = 0) {
    if (depth > 5) return;
    let entries = [];
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
    if (entries.some((entry) => entry.isFile() && entry.name === "SKILL.md")) {
      const file = path.join(dir, "SKILL.md");
      const frontmatter = parseFrontmatter(await safeRead(file, 120_000));
      const info = await stat(file).catch(() => null);
      skills.push({
        name: cleanText(frontmatter.name || path.basename(dir), 100),
        description: cleanText(frontmatter.description || ""),
        path: dir,
        source: root.includes(`${path.sep}.codex${path.sep}`) ? "codex" : root.includes(`${path.sep}.claude${path.sep}`) ? "claude-code" : agent.id,
        modifiedAt: info?.mtime?.toISOString() || null
      });
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || ["node_modules", ".git", ".system"].includes(entry.name)) continue;
      await walk(path.join(dir, entry.name), root, depth + 1);
    }
  }
  for (const root of skillRoots) await walk(root, root);
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

function extractSessionMetadata(text, file, modifiedAt) {
  let cwd = "";
  let title = "";
  for (const line of text.split(/\r?\n/).slice(0, 600)) {
    if (!line.trim()) continue;
    let record;
    try { record = JSON.parse(line); } catch { continue; }
    cwd ||= record.cwd || record.payload?.cwd || "";
    const role = record.role || record.payload?.role || record.message?.role;
    const content = record.content || record.payload?.content || record.message?.content;
    if (!title && role === "user") {
      const raw = Array.isArray(content) ? content.map((item) => item?.text || "").join(" ") : content;
      const candidate = cleanText(raw, 120);
      if (candidate && !candidate.startsWith("<") && !candidate.includes("environment_context")) title = candidate;
    }
    if (title && cwd) break;
  }
  return { id: path.basename(file, ".jsonl"), title: title || "Untitled local session", cwd, modifiedAt };
}

async function scanSessions() {
  const files = [];
  async function walk(dir, depth = 0) {
    if (depth > 6 || files.length >= 3000) return;
    let entries = [];
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full, depth + 1);
      if (entry.isFile() && entry.name.endsWith(".jsonl")) {
        const info = await stat(full).catch(() => null);
        if (info) files.push({ file: full, modifiedAt: info.mtime.toISOString(), size: info.size });
      }
    }
  }
  for (const root of sessionRoots) await walk(root);
  const recent = files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt)).slice(0, 80);
  const sessions = [];
  for (const item of recent) {
    const content = await safeRead(item.file, 500_000);
    sessions.push(extractSessionMetadata(content, item.file, item.modifiedAt));
  }
  return { total: files.length, recent: sessions };
}

async function scanBookmarkFolders() {
  const defaultCandidates = [
    path.join(home, "Library", "Application Support", "Google", "Chrome", "Default", "Bookmarks"),
    path.join(home, ".config", "google-chrome", "Default", "Bookmarks")
  ];
  const candidates = bookmarkFiles.length ? bookmarkFiles : environment ? [] : defaultCandidates;
  const file = candidates.find(existsSync);
  if (!file) return [];
  const text = await safeRead(file, 12_000_000);
  let bookmarks;
  try { bookmarks = JSON.parse(text); } catch { return []; }
  const folders = [];
  function walk(node, trail = []) {
    if (!node) return 0;
    if (node.type === "url") return 1;
    const nextTrail = node.name ? [...trail, node.name] : trail;
    const count = (node.children || []).reduce((sum, child) => sum + walk(child, nextTrail), 0);
    if (node.type === "folder" && node.name && count) folders.push({ name: node.name, trail: trail.join(" / "), urlCount: count });
    return count;
  }
  Object.values(bookmarks.roots || {}).forEach((root) => walk(root));
  return folders.sort((a, b) => b.urlCount - a.urlCount).slice(0, 40);
}

function markdownReport(report) {
  const lines = [
    "# Local AI Workspace Scan",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "> Local metadata report. Review before sharing it with any service or person.",
    "",
    "## Scan roots",
    "",
    ...report.roots.map((root) => `- ${root}`),
    "",
    `## Projects (${report.projects.length})`,
    "",
    ...report.projects.map((project) => `- **${project.name}** · ${project.kind} · ${project.path}${project.gitRemote ? ` · ${project.gitRemote}` : ""}`),
    "",
    `## Skills (${report.skills.length})`,
    "",
    ...report.skills.map((skill) => `- **${skill.name}** · ${skill.source} · ${skill.path}`),
    "",
    `## ${report.agent.displayName} sessions (${report.sessions.total} total; ${report.sessions.recent.length} recent listed)`,
    "",
    ...report.sessions.recent.map((session) => `- **${session.title}** · ${session.cwd || "No cwd"} · ${session.modifiedAt}`),
    "",
    `## Approved bookmark folders (${report.bookmarkFolders.length})`,
    "",
    ...report.bookmarkFolders.map((folder) => `- **${folder.name}** · ${folder.urlCount} URLs${folder.trail ? ` · ${folder.trail}` : ""}`),
    "",
    "## Warnings",
    "",
    ...(report.warnings.length ? report.warnings.map((warning) => `- ${warning}`) : ["- None"]),
    ""
  ];
  return lines.join("\n");
}

await mkdir(outputDir, { recursive: true });
const projects = (await Promise.all(roots.map(scanProjects))).flat().sort((a, b) => (b.modifiedAt || "").localeCompare(a.modifiedAt || ""));
const report = {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  agent,
  privacy: {
    localOnly: true,
    metadataOnly: true,
    excluded: ["environment files", "credentials", "private keys", "cookies", "attachments", "arbitrary document bodies"]
  },
  roots,
  configuredAccess: { skillRoots, sessionRoots, bookmarkFiles },
  projects,
  skills: await scanSkills(),
  sessions: await scanSessions(),
  bookmarkFolders: await scanBookmarkFolders(),
  warnings
};

await writeFile(path.join(outputDir, "scan-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
await writeFile(path.join(outputDir, "scan-report.md"), markdownReport(report), "utf8");
console.log(`Local scan complete: ${path.join(outputDir, "scan-report.md")}`);
console.log(`${report.projects.length} projects · ${report.skills.length} Skills · ${report.sessions.total} ${agent.displayName} sessions`);
