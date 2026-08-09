#!/usr/bin/env node

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { publicMediaReferences } from "../lib/public-assets.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const issues = [];
const warnings = [];

async function readJson(relativePath) {
  try {
    return JSON.parse(await readFile(path.join(root, relativePath), "utf8"));
  } catch (error) {
    issues.push(`${relativePath} cannot be read: ${error.message}`);
    return {};
  }
}

async function readText(relativePath) {
  try {
    return await readFile(path.join(root, relativePath), "utf8");
  } catch (error) {
    issues.push(`${relativePath} cannot be read: ${error.message}`);
    return "";
  }
}

function validateWebUrl(value, label) {
  if (!value) return;
  try {
    const parsed = new URL(value);
    if (!/^https?:$/.test(parsed.protocol)) issues.push(`${label} must use http or https.`);
  } catch {
    issues.push(`${label} is not a valid URL.`);
  }
}

const [site, publicNotes, packageManifest] = await Promise.all([
  readJson("data/site-content.json"),
  readJson("content/public/notes.json"),
  readJson("package.json")
]);

if (!site.profile?.name || !site.profile?.headline) {
  issues.push("data/site-content.json needs a public profile name and headline.");
}
for (const project of site.projects || []) {
  if (!project.id || !project.name) issues.push("Every project needs id and name.");
  validateWebUrl(project.url, `Project ${project.id || "unknown"} URL`);
}
for (const resource of site.resources || []) {
  if (!resource.id || !resource.title) issues.push("Every resource needs id and title.");
  validateWebUrl(resource.url, `Resource ${resource.id || "unknown"} URL`);
}

if (publicNotes.schemaVersion !== 1 || !Array.isArray(publicNotes.notes)) {
  issues.push("content/public/notes.json must use schemaVersion 1 and contain notes.");
}
const ids = new Set();
const slugs = new Set();
for (const note of publicNotes.notes || []) {
  if (!note.id || ids.has(note.id)) issues.push(`Invalid or duplicate public note id: ${note.id || "missing"}`);
  if (!note.slug || slugs.has(note.slug) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(note.slug)) {
    issues.push(`Invalid or duplicate public note slug: ${note.slug || "missing"}`);
  }
  if (!note.title || !note.body) issues.push(`Public note ${note.id || "unknown"} needs title and body.`);
  if (!Array.isArray(note.tags)) issues.push(`Public note ${note.id || "unknown"} tags must be an array.`);
  if (String(note.body || "").includes("/api/notebook/attachments/")) {
    issues.push(`Public note ${note.id || "unknown"} contains a private attachment URL.`);
  }
  try {
    for (const fileName of publicMediaReferences(note.body)) {
      if (!existsSync(path.join(root, "content", "public", "media", fileName))) {
        issues.push(`Public note ${note.id || "unknown"} references missing media: ${fileName}`);
      }
      if (!existsSync(path.join(root, "dist", "client", "media", fileName))) {
        issues.push(`Built public site is missing media: ${fileName}`);
      }
      if (!existsSync(path.join(root, "github-pages-dist", "media", fileName))) {
        issues.push(`GitHub Pages artifact is missing media: ${fileName}`);
      }
    }
  } catch (error) {
    issues.push(`Public note ${note.id || "unknown"} has an unsafe media URL: ${error.message}`);
  }
  ids.add(note.id);
  slugs.add(note.slug);
}

const runtimeFiles = ["public/index.html", "public/app.js", "public/styles.css"];
const runtimeSource = (await Promise.all(runtimeFiles.map((file) => readFile(path.join(root, file), "utf8")))).join("\n");
const assetReferences = new Set([...runtimeSource.matchAll(/\/assets\/[A-Za-z0-9._/-]+/g)].map((match) => match[0]));
for (const reference of assetReferences) {
  if (!existsSync(path.join(root, "public", reference.slice(1)))) issues.push(`Missing runtime asset: ${reference}`);
}
for (const file of [
  "public/vendor/marked.umd.js",
  "public/vendor/purify.min.js",
  "public/vendor/lucide-subset.min.js",
  "public/og.jpg",
  "public/favicon.svg",
  "public/site.webmanifest",
  "public/robots.txt"
]) {
  if (!existsSync(path.join(root, file))) issues.push(`Missing public runtime file: ${file}`);
}

const [builtSite, pagesIndex, sitemap, robots, markedRuntime, purifierRuntime] = await Promise.all([
  readJson("dist/client/site-data.json"),
  readText("github-pages-dist/index.html"),
  readText("github-pages-dist/sitemap.xml"),
  readText("github-pages-dist/robots.txt"),
  readText("public/vendor/marked.umd.js"),
  readText("public/vendor/purify.min.js")
]);
if ((builtSite.notes || []).length !== (publicNotes.notes || []).length) {
  issues.push("Built public notes do not match content/public/notes.json.");
}
if (pagesIndex.includes("__SITE_DATA__") || pagesIndex.includes("__SITE_ORIGIN__")) {
  issues.push("GitHub Pages index still contains an unresolved build placeholder.");
}
const embeddedSiteData = pagesIndex.match(/<meta name="site-data" content="([A-Za-z0-9+/=]+)"/);
try {
  const decodedSite = JSON.parse(Buffer.from(embeddedSiteData?.[1] || "", "base64").toString("utf8"));
  if ((decodedSite.notes || []).length !== (publicNotes.notes || []).length) {
    issues.push("Embedded site data does not contain every public note.");
  }
} catch {
  issues.push("GitHub Pages index has invalid embedded site data.");
}
for (const note of publicNotes.notes || []) {
  const staticArticle = `github-pages-dist/notes/${note.slug}/index.html`;
  const html = await readText(staticArticle);
  const canonicalUrl = `https://xwh-01.github.io/notes/${note.slug}/`;
  if (!html.includes(`<link rel="canonical" href="${canonicalUrl}"`)) {
    issues.push(`${staticArticle} has no canonical URL.`);
  }
  if ((html.match(/<h1(?:\s|>)/g) || []).length !== 1) {
    issues.push(`${staticArticle} must contain exactly one h1.`);
  }
  if (!sitemap.includes(canonicalUrl)) issues.push(`Sitemap is missing ${canonicalUrl}.`);
}
if (!robots.includes("https://xwh-01.github.io/sitemap.xml")) {
  issues.push("GitHub Pages robots.txt does not reference the canonical sitemap.");
}
const markedVersion = packageManifest.dependencies?.marked?.replace(/^[^\d]*/, "");
const purifierVersion = packageManifest.dependencies?.dompurify?.replace(/^[^\d]*/, "");
if (markedVersion && !markedRuntime.includes(`v${markedVersion}`)) warnings.push("Marked browser runtime version could not be verified.");
if (purifierVersion && !purifierRuntime.includes(`DOMPurify ${purifierVersion}`)) warnings.push("DOMPurify browser runtime version could not be verified.");

console.log(`Validation: ${issues.length} errors · ${warnings.length} warnings`);
warnings.forEach((warning) => console.log(`WARN ${warning}`));
issues.forEach((issue) => console.error(`ERROR ${issue}`));
if (issues.length) process.exitCode = 1;
