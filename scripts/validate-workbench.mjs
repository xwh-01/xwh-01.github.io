#!/usr/bin/env node
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = JSON.parse(await readFile(path.join(APP_DIR, "data", "workspace.json"), "utf8"));
let environment = null;
try { environment = JSON.parse(await readFile(path.join(APP_DIR, "data", "environment.json"), "utf8")); } catch { /* legacy workbenches may not have one yet */ }
const issues = [];
const warnings = [];
const workflowIds = new Set();

if (environment) {
  if (environment.approvedByUser !== true && environment.agent?.openMode !== "disabled") issues.push("An unapproved Agent environment must keep conversation actions disabled.");
  if (!environment.agent?.id) issues.push("Agent environment has no primary Agent id.");
  if (!["deep-link", "open-app-and-copy", "copy-prompt", "disabled"].includes(environment.agent?.openMode)) issues.push("Agent environment has an invalid open mode.");
}

function expandHome(value) {
  return String(value || "").replace(/^~(?=$|\/)/, os.homedir());
}

for (const workflow of workspace.workflows || []) {
  if (!workflow.id || workflowIds.has(workflow.id)) issues.push(`Invalid or duplicate workflow id: ${workflow.id || "missing"}`);
  workflowIds.add(workflow.id);
  if (!workflow.name) issues.push(`Workflow ${workflow.id} has no name.`);
}
if (!workflowIds.size) issues.push("At least one workflow is required.");

for (const asset of workspace.assets || []) {
  if (!workflowIds.has(asset.workflowId)) issues.push(`Asset ${asset.id} references unknown workflow ${asset.workflowId}.`);
  if (asset.path && !existsSync(expandHome(asset.path))) warnings.push(`Missing local asset path: ${asset.path}`);
  if (asset.url) {
    try { new URL(asset.url); } catch { issues.push(`Invalid asset URL: ${asset.url}`); }
  }
}

for (const project of workspace.vibeProjects || []) {
  if (project.path && !existsSync(expandHome(project.path))) warnings.push(`Missing Vibe project path: ${project.path}`);
  for (const field of ["githubUrl", "liveUrl"]) {
    if (!project[field]) continue;
    try { new URL(project[field]); } catch { issues.push(`Invalid ${field} for ${project.id}: ${project[field]}`); }
  }
}

for (const skillPath of workspace.starredSkills || []) {
  if (!existsSync(expandHome(skillPath))) warnings.push(`Starred Skill path is not currently available: ${skillPath}`);
}

console.log(`Validation: ${issues.length} errors · ${warnings.length} warnings`);
warnings.forEach((warning) => console.log(`WARN ${warning}`));
issues.forEach((issue) => console.error(`ERROR ${issue}`));
if (issues.length) process.exitCode = 1;
