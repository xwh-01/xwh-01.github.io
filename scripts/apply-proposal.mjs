#!/usr/bin/env node
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(SCRIPT_DIR, "..");
const proposalArg = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
const confirmed = process.argv.includes("--confirmed");

if (!proposalArg) throw new Error("Usage: node scripts/apply-proposal.mjs onboarding/proposal.json --confirmed");
if (!confirmed) throw new Error("Refusing to apply without the explicit --confirmed approval flag.");

const proposalFile = path.resolve(proposalArg);
const proposal = JSON.parse(await readFile(proposalFile, "utf8"));
if (proposal.status !== "approved" || proposal.approvedByUser !== true) {
  throw new Error('Refusing to apply: proposal must contain status="approved" and approvedByUser=true.');
}

function requireArray(value, name, { allowEmpty = true } = {}) {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) throw new Error(`${name} must be ${allowEmpty ? "an array" : "a non-empty array"}.`);
  return value;
}

function validateIds(items, name) {
  const ids = new Set();
  for (const item of items) {
    if (!item?.id || !/^[a-z0-9][a-z0-9-]*$/.test(item.id)) throw new Error(`${name} contains an invalid id: ${item?.id || "missing"}`);
    if (ids.has(item.id)) throw new Error(`${name} contains duplicate id: ${item.id}`);
    ids.add(item.id);
  }
  return ids;
}

const workflows = requireArray(proposal.workflows, "workflows", { allowEmpty: false });
const workflowIds = validateIds(workflows, "workflows");
for (const workflow of workflows) {
  if (!workflow.name || !workflow.description) throw new Error(`Workflow ${workflow.id} needs name and description.`);
  requireArray(workflow.stages || [], `workflow ${workflow.id}.stages`);
  validateIds(workflow.stages || [], `workflow ${workflow.id}.stages`);
}

const assets = requireArray(proposal.assets || [], "assets");
validateIds(assets, "assets");
for (const asset of assets) {
  if (!workflowIds.has(asset.workflowId)) throw new Error(`Asset ${asset.id} references unknown workflow ${asset.workflowId}.`);
  if (!asset.path && !asset.url) throw new Error(`Asset ${asset.id} needs a path or URL.`);
}

const vibeProjects = requireArray(proposal.vibeProjects || [], "vibeProjects");
validateIds(vibeProjects, "vibeProjects");
for (const project of vibeProjects) {
  for (const field of ["githubUrl", "liveUrl"]) {
    if (!project[field]) continue;
    try { new URL(project[field]); } catch { throw new Error(`Vibe project ${project.id} has invalid ${field}.`); }
  }
}

const workspaceFile = path.join(APP_DIR, "data", "workspace.json");
const current = JSON.parse(await readFile(workspaceFile, "utf8"));
const next = {
  workflows,
  skillCategories: proposal.skillCategories?.length ? proposal.skillCategories : current.skillCategories,
  assets,
  vibeProjects,
  threadTitles: proposal.threadTitles || proposal.codexThreadTitles || {},
  skillOverrides: proposal.skillOverrides || {},
  starredSkills: proposal.starredSkills || []
};

const onboardingEnvironmentFile = path.join(APP_DIR, "onboarding", "environment.json");
let environment = null;
try { environment = JSON.parse(await readFile(onboardingEnvironmentFile, "utf8")); } catch { /* validated below */ }
if (!environment || environment.approvedByUser !== true) {
  throw new Error("Refusing to apply: onboarding/environment.json must exist and contain approvedByUser=true.");
}
if (!environment.agent?.id || !["deep-link", "open-app-and-copy", "copy-prompt", "disabled"].includes(environment.agent.openMode)) {
  throw new Error("Refusing to apply: environment Agent configuration is incomplete.");
}

const backupDir = path.join(APP_DIR, "onboarding", "backups");
await mkdir(backupDir, { recursive: true });
const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupFile = path.join(backupDir, `workspace-${timestamp}.json`);
await writeFile(backupFile, `${JSON.stringify(current, null, 2)}\n`, "utf8");
const temporary = `${workspaceFile}.tmp`;
await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, "utf8");
await rename(temporary, workspaceFile);
const environmentFile = path.join(APP_DIR, "data", "environment.json");
await writeFile(`${environmentFile}.tmp`, `${JSON.stringify(environment, null, 2)}\n`, "utf8");
await rename(`${environmentFile}.tmp`, environmentFile);

await writeFile(path.join(APP_DIR, "onboarding", "applied-proposal.json"), `${JSON.stringify({ ...proposal, appliedAt: new Date().toISOString() }, null, 2)}\n`, "utf8");
console.log(`Applied approved proposal to ${workspaceFile}`);
console.log(`Backup created at ${backupFile}`);
