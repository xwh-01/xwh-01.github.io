import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = path.join(root, "dist", "client");
const outputDir = path.join(root, "github-pages-dist");
const repository = String(process.env.GITHUB_REPOSITORY || "");
const [owner = "", repositoryName = ""] = repository.split("/");
const inferredUrl = owner && repositoryName
  ? repositoryName.toLowerCase() === `${owner.toLowerCase()}.github.io`
    ? `https://${owner}.github.io`
    : `https://${owner}.github.io/${repositoryName}`
  : "";
const publicSiteUrl = String(process.env.PUBLIC_SITE_URL || inferredUrl).replace(/\/+$/, "");

await rm(outputDir, { recursive: true, force: true });
await mkdir(outputDir, { recursive: true });
await cp(sourceDir, outputDir, { recursive: true });

const indexFile = path.join(outputDir, "index.html");
const appFile = path.join(outputDir, "app.js");
const cssFile = path.join(outputDir, "styles.css");

const [index, app, css] = await Promise.all([
  readFile(indexFile, "utf8"),
  readFile(appFile, "utf8"),
  readFile(cssFile, "utf8")
]);

const staticIndex = index
  .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-static="true">')
  .replaceAll('="/', '="')
  .replaceAll("__SITE_ORIGIN__", publicSiteUrl || ".");
const staticApp = app
  .replaceAll('"/assets/', '"assets/')
  .replaceAll('"/site-data.json"', '"site-data.json"');
const staticCss = css.replaceAll('url("/', 'url("');

await Promise.all([
  writeFile(indexFile, staticIndex, "utf8"),
  writeFile(appFile, staticApp, "utf8"),
  writeFile(cssFile, staticCss, "utf8"),
  writeFile(path.join(outputDir, ".nojekyll"), "", "utf8")
]);

console.log(`GitHub Pages artifact ready${publicSiteUrl ? ` for ${publicSiteUrl}` : ""}.`);
