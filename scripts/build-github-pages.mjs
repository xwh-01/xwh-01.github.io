import { existsSync } from "node:fs";
import { cp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sanitizeHtml from "sanitize-html";
import { marked } from "marked";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = path.join(root, "dist", "client");
const outputDir = path.join(root, "github-pages-dist");
const buildDir = path.join(root, ".github-pages-building");
const backupDir = path.join(root, ".github-pages-backup");
const repository = String(process.env.GITHUB_REPOSITORY || "");
const [owner = "", repositoryName = ""] = repository.split("/");
const inferredUrl = owner && repositoryName
  ? repositoryName.toLowerCase() === `${owner.toLowerCase()}.github.io`
    ? `https://${owner}.github.io`
    : `https://${owner}.github.io/${repositoryName}`
  : "";
const publicSiteUrl = String(process.env.PUBLIC_SITE_URL || inferredUrl || "https://xwh-01.github.io").replace(/\/+$/, "");

await rm(buildDir, { recursive: true, force: true });
await rm(backupDir, { recursive: true, force: true });
await mkdir(buildDir, { recursive: true });
await cp(sourceDir, buildDir, { recursive: true });

const indexFile = path.join(buildDir, "index.html");
const appFile = path.join(buildDir, "app.js");
const cssFile = path.join(buildDir, "styles.css");
const siteDataFile = path.join(buildDir, "site-data.json");

const [index, app, css, site] = await Promise.all([
  readFile(indexFile, "utf8"),
  readFile(appFile, "utf8"),
  readFile(cssFile, "utf8"),
  readFile(siteDataFile, "utf8").then(JSON.parse),
]);

const staticIndex = index
  .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-static="true">')
  .replaceAll('="/', '="')
  .replace("__SITE_DATA__", Buffer.from(JSON.stringify(site), "utf8").toString("base64"))
  .replaceAll("__SITE_ORIGIN__", publicSiteUrl);
const staticApp = app
  .replaceAll('"/assets/', '"assets/')
  .replaceAll('"/site-data.json"', '"site-data.json"');
const staticCss = css
  .replaceAll('url("/', 'url("')
  .replaceAll("url('/", "url('");

await Promise.all([
  writeFile(indexFile, staticIndex, "utf8"),
  writeFile(appFile, staticApp, "utf8"),
  writeFile(cssFile, staticCss, "utf8"),
  writeFile(path.join(buildDir, "404.html"), staticIndex, "utf8"),
]);

const notes = Array.isArray(site.notes) ? site.notes : [];
await Promise.all(notes.map(async (note) => {
  const noteDir = path.join(buildDir, "notes", note.slug);
  await mkdir(noteDir, { recursive: true });
  await writeFile(path.join(noteDir, "index.html"), renderStaticNote(note), "utf8");
}));

const sitemapUrls = [
  { url: `${publicSiteUrl}/`, lastmod: "" },
  ...notes.map((note) => ({
    url: `${publicSiteUrl}/notes/${encodeURIComponent(note.slug)}/`,
    lastmod: /^\d{4}-\d{2}-\d{2}/.test(note.updatedAt || "") ? note.updatedAt.slice(0, 10) : "",
  })),
];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls.map(({ url, lastmod }) => `  <url><loc>${escapeXml(url)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
await Promise.all([
  writeFile(path.join(buildDir, "sitemap.xml"), sitemap, "utf8"),
  writeFile(path.join(buildDir, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${publicSiteUrl}/sitemap.xml\n`, "utf8"),
]);

const hadPreviousBuild = existsSync(outputDir);
if (hadPreviousBuild) await rename(outputDir, backupDir);
try {
  await rename(buildDir, outputDir);
} catch (error) {
  if (hadPreviousBuild) await rename(backupDir, outputDir);
  throw error;
}
await rm(backupDir, { recursive: true, force: true });

console.log(`GitHub Pages artifact ready for ${publicSiteUrl} with ${notes.length} static article(s).`);

function renderStaticNote(note) {
  const title = String(note.title || "公开笔记");
  const description = String(note.excerpt || "New的笔记公开文章");
  const canonical = `${publicSiteUrl}/notes/${encodeURIComponent(note.slug)}/`;
  const markdown = withoutDuplicateTitle(String(note.body || ""), title);
  const body = sanitizeHtml(marked.parse(markdown, { gfm: true, breaks: true }), {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "h1", "h2"]),
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title", "width", "height", "loading"],
      code: ["class"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attributes) => ({
        tagName,
        attribs: {
          ...attributes,
          ...(attributes.href?.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {}),
        },
      }),
      img: (tagName, attributes) => ({ tagName, attribs: { ...attributes, loading: "lazy" } }),
    },
  });
  const tags = (note.tags || []).map((tag) => `<span>#${escapeHtml(tag)}</span>`).join("");

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#243329" />
    <meta name="robots" content="index,follow,max-image-preview:large" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'none'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'none'" />
    <meta name="description" content="${escapeHtml(description)}" />
    <meta property="og:type" content="article" />
    <meta property="og:locale" content="zh_CN" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(canonical)}" />
    <meta property="og:image" content="${escapeHtml(`${publicSiteUrl}/og.jpg`)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <title>${escapeHtml(title)} · New的笔记</title>
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    <link rel="icon" href="../../favicon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="../../styles.css" />
  </head>
  <body class="static-note-page">
    <header class="static-note-nav"><a href="../../#/notes">返回 New的笔记</a></header>
    <main class="static-note-main">
      <article class="static-note-article">
        <header>
          <small>${escapeHtml(note.domain || "notes")} · ${escapeHtml(formatDate(note.updatedAt))}</small>
          <h1>${escapeHtml(title)}</h1>
          <p>${escapeHtml(description)}</p>
          <div>${tags}</div>
        </header>
        <div class="markdown-preview public-markdown">${body}</div>
      </article>
    </main>
  </body>
</html>
`;
}

function withoutDuplicateTitle(source, title) {
  const heading = source.match(/^\s*#\s+(.+?)\s*(?:\r?\n|$)/);
  return heading && heading[1].trim() === title.trim() ? source.slice(heading[0].length) : source;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric" }).format(date);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeXml(value) {
  return escapeHtml(value);
}
