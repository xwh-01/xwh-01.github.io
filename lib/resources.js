import { createHash } from "node:crypto";

export const RESOURCE_CATEGORIES = [
  { id: "inspiration", name: "设计灵感" },
  { id: "ui-ux", name: "UI / UX 案例" },
  { id: "motion", name: "动效与组件" },
  { id: "tools", name: "创作工具" },
  { id: "assets", name: "素材资源" },
  { id: "ai-design", name: "AI 设计" },
  { id: "platforms", name: "项目平台" }
];

const CATEGORY_RULES = [
  ["platforms", /netlify|vercel|github|taobao|helloimg/i],
  ["ai-design", /variant|weave|stitch|ai supply/i],
  ["motion", /jitter|react bits|motion|animation|design spells/i],
  ["ui-ux", /mobbin|pageflows|siteinspire|lapa|httpster|landbook|awwwards|godly|design everywhere/i],
  ["assets", /unsplash|pinterest|overflow|office club|cosmos|素材|图库/i],
  ["tools", /canva|稿定|cover|huemint|figma|uisdc|设计导航/i]
];

function cleanTitle(value) {
  return String(value || "未命名网页").replace(/^\(\d+\)\s*/, "").trim();
}

function resourceCategory(title, url) {
  const haystack = `${title} ${url}`;
  return CATEGORY_RULES.find(([, pattern]) => pattern.test(haystack))?.[0] || "inspiration";
}

function stableResourceId(url) {
  const parsed = new URL(url);
  const host = parsed.hostname.replace(/^www\./, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
  const hash = createHash("sha1").update(url).digest("hex").slice(0, 8);
  return `${host || "website"}-${hash}`;
}

function foldersIn(node, result = []) {
  if (!node || typeof node !== "object") return result;
  if (node.type === "folder") result.push(node);
  for (const child of node.children || []) foldersIn(child, result);
  for (const value of Object.values(node.roots || {})) foldersIn(value, result);
  return result;
}

function urlsIn(node, result = []) {
  if (!node || typeof node !== "object") return result;
  if (node.type === "url" && node.url) result.push(node);
  for (const child of node.children || []) urlsIn(child, result);
  return result;
}

export function importBookmarkFolder(bookmarks, folderName = "Design") {
  const matches = foldersIn(bookmarks).filter((folder) => folder.name === folderName);
  if (!matches.length) throw new Error(`找不到 Chrome 书签文件夹：${folderName}`);
  const folder = matches.sort((a, b) => urlsIn(b, []).length - urlsIn(a, []).length)[0];
  const seen = new Set();
  return urlsIn(folder, []).flatMap((bookmark) => {
    let parsed;
    try { parsed = new URL(bookmark.url); } catch { return []; }
    if (!/^https?:$/.test(parsed.protocol)) return [];
    const normalizedUrl = parsed.toString();
    if (seen.has(normalizedUrl)) return [];
    seen.add(normalizedUrl);
    const title = cleanTitle(bookmark.name);
    const categoryId = resourceCategory(title, normalizedUrl);
    return [{
      id: stableResourceId(normalizedUrl),
      title,
      url: normalizedUrl,
      domain: parsed.hostname.replace(/^www\./, ""),
      categoryId,
      source: `Chrome / ${folderName}`,
      addedAt: bookmark.date_added || null,
      thumbnail: null
    }];
  });
}

export function mergeResourceState(resources, state = {}) {
  const removedIds = new Set(state.removedIds || []);
  return resources
    .filter((resource) => !removedIds.has(resource.id))
    .map((resource) => ({
      ...resource,
      lastVisitedAt: state.visits?.[resource.id]?.lastVisitedAt || null
    }));
}

export function resourceCategoryCounts(resources) {
  return RESOURCE_CATEGORIES.map((category) => ({
    ...category,
    count: resources.filter((resource) => resource.categoryId === category.id).length
  })).filter((category) => category.count > 0);
}

