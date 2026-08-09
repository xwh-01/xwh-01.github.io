const app = document.querySelector("#app");
const toast = document.querySelector("#toast");
const transitionVeil = document.querySelector("#transitionVeil");
const confirmDialog = document.querySelector("#confirmDialog");
const confirmInput = document.querySelector("#confirmInput");
const confirmMessage = document.querySelector("#confirmMessage");
const confirmDeleteBtn = document.querySelector("#confirmDeleteBtn");
const STATIC_MODE = document.documentElement.dataset.static === "true";

const DOMAINS = [
  { id: "inbox", name: "妖怪邮驿", short: "Inbox", icon: "mail" },
  { id: "journal", name: "日常手记", short: "今日", icon: "calendar-days" },
  { id: "notes", name: "知识札记", short: "知识", icon: "book-open" },
  { id: "ideas", name: "灵感与创作", short: "灵感", icon: "sparkles" },
  { id: "projects", name: "项目行旅", short: "项目", icon: "hammer" },
  { id: "memories", name: "生活档案", short: "回忆", icon: "image" },
  { id: "ai", name: "AI 协作", short: "AI", icon: "bot" }
];

const LOCATIONS = [
  {
    id: "notebook",
    name: "猫咪老师",
    trueName: "斑",
    place: "藤原家的廊下",
    section: "笔记中心",
    character: "/assets/ayakashi/generated/nyanko-madara-v4.webp",
    width: 1536,
    height: 1024,
    scene: "/assets/ayakashi/scene-home-3.jpg",
    className: "yokai-nyanko"
  },
  {
    id: "projects",
    name: "三篠",
    trueName: "三篠",
    place: "东方之森",
    section: "项目工坊",
    character: "/assets/ayakashi/generated/misuzu-v4.webp",
    width: 1536,
    height: 1024,
    scene: "/assets/ayakashi/scene-east-4.jpg",
    className: "yokai-misuzu"
  },
  {
    id: "collections",
    name: "丙",
    trueName: "丙",
    place: "八原的夜宴",
    section: "问题解决站",
    character: "/assets/ayakashi/generated/hinoe-v4.webp",
    width: 932,
    height: 1688,
    scene: "/assets/ayakashi/scene-east-2.jpg",
    className: "yokai-hinoe"
  },
  {
    id: "helpers",
    name: "小狐狸",
    trueName: "子狐",
    place: "山里的家",
    section: "资源中心",
    character: "/assets/ayakashi/generated/little-fox-v4.webp",
    width: 1022,
    height: 1539,
    scene: "/assets/ayakashi/scene-fox-4.jpg",
    className: "yokai-fox"
  }
];

const state = {
  view: "map",
  site: null,
  dashboard: null,
  overview: null,
  notes: [],
  selected: null,
  publicNote: null,
  publicNoteQuery: "",
  localAvailable: false,
  editorMode: "write",
  filters: { query: "", domain: "", tag: "", favorite: false, archived: false },
  resourceQuery: "",
  helperQuery: "",
  saving: false
};

let saveTimer = null;
let searchTimer = null;
let markdownRuntimePromise = null;

const VIEW_ROUTES = {
  map: "#/",
  notebook: "#/notes",
  projects: "#/projects",
  collections: "#/solutions",
  helpers: "#/resources",
  studio: "#/studio",
  inbox: "#/inbox"
};
const ROUTE_VIEWS = new Map(Object.entries(VIEW_ROUTES).map(([view, route]) => [route.slice(2), view]));
const VISITED_DESTINATIONS_KEY = "new-notebook-visited-destinations";
const visitedDestinations = new Set(readVisitedDestinations());

function readVisitedDestinations() {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(VISITED_DESTINATIONS_KEY) || "[]");
    return Array.isArray(stored) ? stored.filter((id) => LOCATIONS.some((location) => location.id === id)) : [];
  } catch {
    return [];
  }
}

function rememberDestination(view) {
  visitedDestinations.add(view);
  try {
    window.sessionStorage.setItem(VISITED_DESTINATIONS_KEY, JSON.stringify([...visitedDestinations]));
  } catch {
    // Navigation still works when session storage is unavailable.
  }
}

function routeFromLocation() {
  const path = window.location.hash.replace(/^#\/?/, "").replace(/\/+$/, "");
  if (!path) return { view: "map", noteKey: "", valid: true };
  const [section, encodedKey = ""] = path.split("/");
  if (section === "notes") {
    try {
      return { view: "notebook", noteKey: decodeURIComponent(encodedKey), valid: true };
    } catch {
      return { view: "map", noteKey: "", valid: false };
    }
  }
  const view = ROUTE_VIEWS.get(section);
  return view ? { view, noteKey: "", valid: true } : { view: "map", noteKey: "", valid: false };
}

function routeForState() {
  if (state.view === "notebook" && state.publicNote) {
    return `#/notes/${encodeURIComponent(state.publicNote.slug || state.publicNote.id)}`;
  }
  return VIEW_ROUTES[state.view] || VIEW_ROUTES.map;
}

function syncHistory(mode = "push") {
  const route = routeForState();
  if (window.location.hash === route) return;
  window.history[mode === "replace" ? "replaceState" : "pushState"](null, "", route);
}

async function resolvePublicNote(noteKey) {
  if (!noteKey) return null;
  const bundled = state.site?.notes?.find((note) =>
    (note.slug === noteKey || note.id === noteKey) && typeof note.body === "string"
  );
  if (bundled) return bundled;
  if (!STATIC_MODE) {
    try { return await api(`/api/site/notes/${encodeURIComponent(noteKey)}`); }
    catch { return null; }
  }
  return null;
}

async function restoreRouteFromLocation() {
  const route = routeFromLocation();
  const localOnly = ["studio", "inbox"].includes(route.view);
  state.view = localOnly && !state.localAvailable ? "map" : route.view;
  state.publicNote = state.view === "notebook" ? await resolvePublicNote(route.noteKey) : null;
  if (state.publicNote) await ensureMarkdownRuntime();
  if (["studio", "inbox"].includes(state.view)) await ensureMarkdownRuntime();
  if (["studio", "inbox"].includes(state.view)) await loadNotes({ keepSelection: false });
  if (!route.valid || (localOnly && !state.localAvailable) || (route.noteKey && !state.publicNote)) {
    state.view = route.noteKey && !state.publicNote ? "notebook" : state.view;
    syncHistory("replace");
  }
}

function icon(name, size = 18) {
  return `<i data-lucide="${name}" width="${size}" height="${size}" aria-hidden="true"></i>`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function safeExternalUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function formatDate(value, withTime = false) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {})
  }).format(date);
}

function domainFor(id) {
  return DOMAINS.find((domain) => domain.id === id) || DOMAINS[0];
}

function renderMarkdown(body) {
  const source = String(body || "");
  if (!window.marked?.parse) return `<p>${escapeHtml(source).replace(/\n/g, "<br>")}</p>`;
  const dirty = window.marked.parse(source, { gfm: true, breaks: true });
  return window.DOMPurify
    ? window.DOMPurify.sanitize(dirty, { USE_PROFILES: { html: true } })
    : `<p>${escapeHtml(source).replace(/\n/g, "<br>")}</p>`;
}

function ensureMarkdownRuntime() {
  if (window.marked?.parse && window.DOMPurify?.sanitize) return Promise.resolve();
  if (markdownRuntimePromise) return markdownRuntimePromise;
  const prefix = STATIC_MODE ? "" : "/";
  markdownRuntimePromise = Promise.all([
    loadRuntimeScript(`${prefix}vendor/marked.umd.js`, () => window.marked?.parse),
    loadRuntimeScript(`${prefix}vendor/purify.min.js`, () => window.DOMPurify?.sanitize)
  ]).then(() => undefined).catch((error) => {
    markdownRuntimePromise = null;
    throw error;
  });
  return markdownRuntimePromise;
}

function loadRuntimeScript(src, ready) {
  if (ready()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => ready() ? resolve() : reject(new Error(`Runtime did not initialize: ${src}`));
    script.onerror = () => reject(new Error(`Runtime failed to load: ${src}`));
    document.head.appendChild(script);
  });
}

function publicNoteBody(note) {
  const source = String(note?.body || "");
  const heading = source.match(/^\s*#\s+(.+?)\s*(?:\r?\n|$)/);
  return heading && heading[1].trim() === String(note?.title || "").trim()
    ? source.slice(heading[0].length)
    : source;
}

function mountIcons() {
  window.lucide?.createIcons({ attrs: { "stroke-width": 1.8 } });
}

document.querySelector("[data-lucide-runtime]")?.addEventListener("load", mountIcons);

function warmTransitionPortrait() {
  const portrait = document.querySelector("[data-ritual-portrait]");
  if (portrait && !portrait.src) portrait.src = portrait.dataset.src;
}

window.addEventListener("load", () => {
  const delay = window.matchMedia("(max-width: 640px)").matches ? 8000 : 3000;
  window.setTimeout(warmTransitionPortrait, delay);
}, { once: true });

function showToast(message, tone = "default") {
  toast.textContent = message;
  toast.dataset.tone = tone;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 2600);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "content-type": "application/json",
      "x-workbench-request": "1",
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `请求失败 (${response.status})`);
  return data;
}

async function loadPublicSite() {
  if (!STATIC_MODE) {
    try {
      const site = await api("/api/site");
      state.localAvailable = true;
      return site;
    } catch {
      // A static export intentionally has no local API.
    }
  }
  if (STATIC_MODE) {
    const encoded = document.querySelector('meta[name="site-data"]')?.content || "";
    if (encoded && encoded !== "__SITE_DATA__") {
      const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
      state.localAvailable = false;
      return JSON.parse(new TextDecoder().decode(bytes));
    }
  }
  const response = await fetch(STATIC_MODE ? "site-data.json" : "/site-data.json", { cache: "no-store" });
  if (!response.ok) throw new Error("公开内容没有加载成功");
  state.localAvailable = false;
  return response.json();
}

async function loadInitial() {
  try {
    state.site = await loadPublicSite();
    const [dashboardResult, overviewResult] = STATIC_MODE
      ? [{ status: "rejected" }, { status: "rejected" }]
      : await Promise.allSettled([api("/api/dashboard"), api("/api/notebook/overview")]);
    state.dashboard = dashboardResult.status === "fulfilled" ? dashboardResult.value : { vibeProjects: [], webResources: [], skills: [] };
    state.overview = overviewResult.status === "fulfilled"
      ? overviewResult.value
      : { total: 0, inbox: 0, favorites: 0, published: state.site?.notes?.length || 0, domains: {}, tags: [] };
    await restoreRouteFromLocation();
    render();
  } catch (error) {
    app.innerHTML = `<section class="fatal-state"><span>!</span><h1>手记没有打开</h1><p>${escapeHtml(error.message)}</p><button data-retry>重试</button></section>`;
  }
}

function render() {
  document.body.dataset.view = state.view;
  if (state.view === "map") app.innerHTML = renderMap();
  else if (state.view === "notebook") app.innerHTML = renderPublicNotes();
  else if (["studio", "inbox"].includes(state.view)) app.innerHTML = renderNotebook();
  else app.innerHTML = renderDestination();
  const title = state.publicNote?.title || {
    notebook: "笔记中心",
    projects: "项目工坊",
    collections: "问题解决站",
    helpers: "资源中心",
    studio: "本地写作台",
    inbox: "妖怪邮驿"
  }[state.view];
  document.title = title ? `${title} · New的笔记` : "New的笔记 · 项目与解决记录";
  mountIcons();
  if (state.view === "map") {
    window.requestAnimationFrame(() => {
      const canvas = document.querySelector(".rural-map .map-canvas");
      if (canvas && window.matchMedia("(max-width: 800px)").matches && canvas.scrollWidth > canvas.clientWidth) {
        canvas.scrollLeft = Math.round((canvas.scrollWidth - canvas.clientWidth) * .42);
      }
      hydrateDeferredMapArt();
    });
  }
}

function hydrateDeferredMapArt() {
  const reveal = () => {
    document.querySelectorAll("[data-map-src]").forEach((image) => {
      image.src = image.dataset.mapSrc;
      image.removeAttribute("data-map-src");
    });
  };
  window.setTimeout(() => {
    if ("requestIdleCallback" in window) window.requestIdleCallback(reveal, { timeout: 900 });
    else reveal();
  }, 700);
}

function fireflies() {
  return Array.from({ length: 16 }, (_, index) => {
    const left = 4 + ((index * 23) % 92);
    const top = 14 + ((index * 37) % 68);
    const delay = -((index * 0.47) % 5).toFixed(2);
    return `<i class="firefly" style="--left:${left}%;--top:${top}%;--delay:${delay}s"></i>`;
  }).join("");
}

function renderMap() {
  const overview = state.overview || { total: 0, inbox: 0, favorites: 0 };
  const site = state.site || { profile: {}, notes: [], projects: [], solutions: [], resources: [] };
  const profile = site.profile || {};
  const compactMap = window.matchMedia("(max-width: 640px)").matches;
  const mapWidth = compactMap ? 1280 : 1672;
  const mapHeight = compactMap ? 720 : 941;
  const mapBackground = compactMap
    ? "/assets/ayakashi/generated/natsume-map-background-mobile-v4.webp"
    : "/assets/ayakashi/generated/natsume-map-background-v4.webp";
  const mapLandmarks = compactMap
    ? "/assets/ayakashi/generated/natsume-landmarks-mobile-v4.webp"
    : "/assets/ayakashi/generated/natsume-landmarks-v4.webp";
  const counts = {
    notebook: site.notes?.length || 0,
    projects: site.projects?.length || 0,
    collections: site.solutions?.length || 0,
    helpers: site.resources?.length || 0
  };
  const now = new Date();
  const dateText = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(now);
  return `
    <section class="map-page rural-map" aria-label="友人帐田园地图">
      <div class="paper-grain" aria-hidden="true"></div>
      <header class="map-titlebar">
        <div class="map-title">
          <span class="title-seal">${escapeHtml(profile.monogram || "友")}</span>
          <div>
            <small>${escapeHtml(profile.eyebrow || "PERSONAL WEB")} · ${escapeHtml(dateText)}</small>
            <h1>${escapeHtml(profile.headline || "听见名字的地方")}</h1>
            <p>${escapeHtml(profile.bio || "")}</p>
          </div>
        </div>
        <div class="map-summary" aria-label="手记摘要">
          <span><strong>${counts.notebook}</strong> 文章</span>
          <span><strong>${counts.projects}</strong> 项目</span>
          ${state.localAvailable ? `<button class="inbox-seal" data-go="studio" title="本地写作台" aria-label="进入本地写作台">${icon("pen-line", 17)}<em>${overview.total || 0}</em></button>` : ""}
          <details class="map-menu">
            <summary title="打开分区导航" aria-label="打开分区导航">${icon("menu", 18)}</summary>
            <nav class="map-menu-panel" aria-label="网站分区">
              ${LOCATIONS.map((location) => `
                <button data-go="${location.id}">
                  <span>${escapeHtml(location.section)}</span><em>${counts[location.id] || 0}</em>
                </button>
              `).join("")}
            </nav>
          </details>
          <button class="icon-button map-refresh" data-refresh title="刷新" aria-label="刷新">${icon("refresh-cw")}</button>
        </div>
      </header>

      <div class="map-canvas">
        <div class="map-world">
          <div class="rural-map-stage map-background-layer">
            <img class="rural-map-art" src="${mapBackground}" alt="夏日山村里，古树森林、藤原家、神社、木桥、河流、稻田与山间小屋连成一片" width="${mapWidth}" height="${mapHeight}" decoding="async" fetchpriority="high" />
          </div>
          <div class="rural-map-stage map-landmark-layer" aria-hidden="true">
            <img class="map-landmark-art" ${compactMap ? `data-map-src="${mapLandmarks}"` : `src="${mapLandmarks}"`} alt="" width="${mapWidth}" height="${mapHeight}" decoding="async" fetchpriority="low" />
          </div>
          <div class="map-character-layer" aria-hidden="true">
            ${LOCATIONS.map((location) => `
              <span class="map-character-presentation character-${location.id} ${location.className}" data-location="${location.id}">
                <img class="map-character" ${compactMap && location.id !== "notebook" ? `data-map-src="${location.character}"` : `src="${location.character}"`} alt="" width="${location.width}" height="${location.height}" decoding="async" fetchpriority="low" draggable="false" />
              </span>
            `).join("")}
          </div>
          <div class="map-atmosphere-layer" aria-hidden="true">
            <div class="map-sunlight"></div>
            <div class="map-cloud map-cloud-one"></div>
            <div class="map-cloud map-cloud-two"></div>
            <div class="map-wind map-wind-one"></div>
            <div class="map-wind map-wind-two"></div>
            ${fireflies()}
          </div>
          <nav class="map-locations rural-hotspots" aria-label="妖怪居所">
            ${LOCATIONS.map((location) => `
              <button class="map-location rural-hotspot hotspot-${location.id} ${location.className}" data-go="${location.id}" data-location="${location.id}" aria-label="跟随${location.name}进入${location.place}，${counts[location.id] || 0} 项">
                <span class="visually-hidden">${location.name}，${location.place}，${location.section}，${counts[location.id] || 0} 项</span>
              </button>
            `).join("")}
          </nav>
          <div class="map-label-layer" aria-hidden="true">
            ${LOCATIONS.map((location) => `
              <span class="map-location-label label-${location.id}" data-location="${location.id}">
                <small>${location.place}</small>
                <strong>${location.section}</strong>
                <span>${location.name} ${icon("wind", 13)}<em>${counts[location.id] || 0}</em></span>
              </span>
            `).join("")}
          </div>
        </div>

        <div class="map-site-note">
          <span>听见名字的地方</span>
          <strong>${escapeHtml(profile.name || "我的个人站")}</strong>
          <p>${escapeHtml(profile.location || "")}</p>
          <em>${escapeHtml(profile.status || "")}</em>
        </div>
      </div>
    </section>`;
}

function renderPublicNotes() {
  const allNotes = state.site?.notes || [];
  const query = state.publicNoteQuery.trim().toLowerCase();
  const notes = allNotes.filter((note) => `${note.title} ${note.excerpt} ${(note.tags || []).join(" ")}`.toLowerCase().includes(query));
  if (state.publicNote) return renderPublicNote(state.publicNote);
  const actions = `
    <label class="header-search">${icon("search", 15)}<input id="publicNoteSearch" value="${escapeHtml(state.publicNoteQuery)}" placeholder="搜索公开笔记" /></label>
    ${state.localAvailable ? `<button class="secondary-button" data-go="studio">${icon("pen-line", 15)}<span>本地写作台</span></button>` : ""}`;
  return `
    <section class="room-page scenic-room public-notes-room">
      <div class="room-backdrop" aria-hidden="true"></div><div class="paper-grain" aria-hidden="true"></div>
      ${roomHeader({ kicker: `藤原家 · PUBLISHED NOTES ${notes.length}`, title: "笔记中心", iconName: "book-open", actions })}
      <div class="destination-panel public-notes-panel">
        <div class="section-intro">
          <span>01 / NOTES</span>
          <div><h2>不是信息的堆积，是我愿意再次回来的思考。</h2><p>只有在写作台中明确标记为“已公开”的内容，才会出现在这里。</p></div>
        </div>
        ${notes.length ? `<div class="public-note-grid">${notes.map((note, index) => {
          const staticArticle = STATIC_MODE && note.slug ? `notes/${encodeURIComponent(note.slug)}/` : "";
          const tag = staticArticle ? "a" : "button";
          const openAttribute = staticArticle
            ? `href="${escapeHtml(staticArticle)}"`
            : `type="button" data-open-public-note="${escapeHtml(note.id)}"`;
          return `
          <${tag} class="public-note-card ${index === 0 ? "featured" : ""}" ${openAttribute}>
            <span class="note-card-number">${String(index + 1).padStart(2, "0")}</span>
            <small>${escapeHtml(domainFor(note.domain).name)} · ${formatDate(note.updatedAt)}</small>
            <h2>${escapeHtml(note.title)}</h2>
            <p>${escapeHtml(note.excerpt || "打开这篇手记继续阅读。")}</p>
            <footer><span>${(note.tags || []).slice(0, 3).map((tag) => `#${escapeHtml(tag)}`).join(" ") || "未分类"}</span>${icon("arrow-right", 17)}</footer>
          </${tag}>`;
        }).join("")}</div>` : `
          <div class="publish-empty">
            <span>${icon("book-dashed", 30)}</span>
            <div><small>THE FIRST PUBLIC NOTE</small><h2>公开书架还在等第一篇文章</h2><p>进入本地写作台，写完后点亮“公开”按钮；私人草稿不会出现在这里。</p></div>
            ${state.localAvailable ? `<button class="primary-button" data-go="studio">${icon("pen-line", 16)}<span>去写第一篇</span></button>` : ""}
          </div>`}
      </div>
    </section>`;
}

function renderPublicNote(note) {
  return `
    <section class="room-page scenic-room public-reader-room">
      <div class="room-backdrop" aria-hidden="true"></div><div class="paper-grain" aria-hidden="true"></div>
      ${roomHeader({ kicker: `${escapeHtml(domainFor(note.domain).name)} · ${formatDate(note.updatedAt)}`, title: escapeHtml(note.title), iconName: "book-open" })}
      <article class="public-reader">
        <button class="reader-back" data-close-public-note>${icon("arrow-left", 15)}<span>返回文章列表</span></button>
        <header><div>${(note.tags || []).map((tag) => `<span>#${escapeHtml(tag)}</span>`).join("")}</div><p>${escapeHtml(note.excerpt || "")}</p></header>
        <div class="markdown-preview public-markdown">${renderMarkdown(publicNoteBody(note))}</div>
      </article>
    </section>`;
}

function roomHeader({ kicker, title, iconName, actions = "" }) {
  return `
    <header class="room-header">
      <button class="back-button" data-back-map title="返回地图" aria-label="返回地图">${icon("arrow-left", 17)}<span>返回地图</span></button>
      <div class="room-heading">
        <span>${icon(iconName, 23)}</span>
        <div><small>${kicker}</small><h1>${title}</h1></div>
      </div>
      <div class="room-actions">${actions}</div>
    </header>`;
}

function notebookQuery() {
  const params = new URLSearchParams();
  const forcedDomain = state.view === "inbox" ? "inbox" : state.filters.domain;
  if (state.filters.query) params.set("q", state.filters.query);
  if (forcedDomain) params.set("domain", forcedDomain);
  if (state.filters.tag) params.set("tag", state.filters.tag);
  if (state.filters.favorite) params.set("favorite", "true");
  if (state.filters.archived) params.set("archived", "true");
  return params.toString();
}

async function loadNotes({ keepSelection = true } = {}) {
  const result = await api(`/api/notebook/notes?${notebookQuery()}`);
  state.notes = result.notes || [];
  state.overview = await api("/api/notebook/overview");
  if (!keepSelection || !state.notes.some((note) => note.id === state.selected?.id)) state.selected = null;
}

function filterButton(label, iconName, active, attributes, count = "") {
  return `<button class="filter-button ${active ? "active" : ""}" ${attributes}>${icon(iconName, 16)}<span>${label}</span>${count !== "" ? `<em>${count}</em>` : ""}</button>`;
}

function renderNotebook() {
  const isInbox = state.view === "inbox";
  const overview = state.overview || { domains: {}, tags: [], favorites: 0, archived: 0 };
  const title = isInbox ? "妖怪邮驿" : "本地写作台";
  const kicker = isInbox ? "INBOX & ARCHIVE" : `PRIVATE STUDIO · ${overview.published || 0} PUBLISHED`;
  const actions = `
    ${isInbox ? "" : `<button class="secondary-button" data-go="notebook" title="查看公开书架">${icon("globe-2", 16)}<span>公开书架</span></button>`}
    <button class="secondary-button" data-open-codex title="唤起 Codex" aria-label="唤起 Codex">${icon("bot", 16)}<span>唤起 Codex</span></button>
    <button class="primary-button" data-new-note title="新手记" aria-label="新手记">${icon("file-plus-2", 16)}<span>新手记</span></button>`;
  return `
    <section class="room-page notebook-room ${isInbox ? "inbox-room" : ""}">
      <div class="room-backdrop" aria-hidden="true"></div>
      <div class="paper-grain" aria-hidden="true"></div>
      ${roomHeader({ kicker, title, iconName: isInbox ? "mail-open" : "book-heart", actions })}
      <div class="notebook-workspace">
        <aside class="notebook-sidebar" aria-label="笔记筛选">
          <label class="search-field">
            ${icon("search", 16)}
            <input id="noteSearch" value="${escapeHtml(state.filters.query)}" placeholder="搜索手记" autocomplete="off" />
          </label>
          <div class="filter-stack">
            ${filterButton("全部手记", "library", !isInbox && !state.filters.domain && !state.filters.favorite && !state.filters.archived, "data-filter-all", overview.total || 0)}
            ${filterButton("我的收藏", "star", state.filters.favorite, "data-filter-favorite", overview.favorites || 0)}
            ${filterButton("归档卷", "archive", state.filters.archived, "data-filter-archived", overview.archived || 0)}
          </div>
          ${!isInbox ? `<p class="sidebar-caption">领域</p><div class="filter-stack domain-stack">
            ${DOMAINS.filter((domain) => domain.id !== "inbox").map((domain) => filterButton(domain.name, domain.icon, state.filters.domain === domain.id, `data-filter-domain="${domain.id}"`, overview.domains?.[domain.id] || 0)).join("")}
          </div>` : ""}
          ${(overview.tags || []).length ? `<p class="sidebar-caption">标签</p><div class="tag-cloud">${overview.tags.slice(0, 14).map((tag) => `<button class="tag-chip ${state.filters.tag === tag ? "active" : ""}" data-filter-tag="${escapeHtml(tag)}">#${escapeHtml(tag)}</button>`).join("")}</div>` : ""}
        </aside>

        <section class="note-index" aria-label="手记列表">
          <div class="index-heading">
            <div><small>${state.filters.archived ? "ARCHIVE" : isInbox ? "UNSORTED" : "RECENT"}</small><strong>${state.notes.length} 篇</strong></div>
            <button class="icon-button" data-refresh-notes title="刷新手记" aria-label="刷新手记">${icon("refresh-cw", 16)}</button>
          </div>
          <div class="note-list">
            ${state.notes.length ? state.notes.map(renderNoteRow).join("") : renderNoteEmpty(isInbox)}
          </div>
        </section>

        <section class="editor-shell" aria-label="手记编辑器">
          ${state.selected ? renderEditor(state.selected) : renderEditorEmpty(isInbox)}
        </section>
      </div>
    </section>`;
}

function renderNoteRow(note) {
  const domain = domainFor(note.domain);
  return `
    <button class="note-row ${state.selected?.id === note.id ? "active" : ""}" data-note-id="${note.id}">
      <span class="note-row-top"><small>${icon(domain.icon, 13)} ${domain.short}</small><span class="note-row-signals">${note.published ? icon("globe-2", 14) : ""}${note.favorite ? icon("star", 14) : ""}</span></span>
      <strong>${escapeHtml(note.title)}</strong>
      <p>${escapeHtml(note.excerpt || "还没有写下正文")}</p>
      <span class="note-row-meta"><time>${formatDate(note.updatedAt, true)}</time><em>${(note.tags || []).slice(0, 2).map((tag) => `#${escapeHtml(tag)}`).join(" ")}</em></span>
    </button>`;
}

function renderNoteEmpty(isInbox) {
  return `<div class="note-empty"><span class="empty-spirit" aria-hidden="true"><i></i></span><strong>${isInbox ? "邮驿很安静" : "书页还是空的"}</strong><p>${isInbox ? "快速记录会先来到这里。" : "新建一篇手记。"}</p></div>`;
}

function renderEditorEmpty(isInbox) {
  return `<div class="editor-empty"><span class="ink-creature" aria-hidden="true"><i></i><b></b></span><small>${isInbox ? "POST OFFICE" : "WRITING ROOM"}</small><h2>${isInbox ? "选择一封来信" : "选择或新建一篇手记"}</h2></div>`;
}

function renderEditor(note) {
  const isArchived = note.archived;
  const preview = renderMarkdown(note.body);
  return `
    <div class="editor-head">
      <div class="editor-mode" role="tablist" aria-label="编辑模式">
        <button class="${state.editorMode === "write" ? "active" : ""}" data-editor-mode="write" role="tab">编辑</button>
        <button class="${state.editorMode === "preview" ? "active" : ""}" data-editor-mode="preview" role="tab">预览</button>
      </div>
      <span id="saveStatus" class="save-status">已保存</span>
      <div class="editor-actions">
        <button class="icon-button ${note.published ? "is-published" : ""}" data-toggle-published title="${note.published ? "取消公开" : "公开发布"}" aria-label="${note.published ? "取消公开" : "公开发布"}" aria-pressed="${note.published ? "true" : "false"}">${icon("globe-2", 17)}</button>
        <button class="icon-button ${note.favorite ? "is-favorite" : ""}" data-toggle-favorite title="收藏" aria-label="收藏">${icon("star", 17)}</button>
        <button class="icon-button" data-duplicate-note title="复制手记" aria-label="复制手记">${icon("copy", 17)}</button>
        <button class="icon-button" data-export-note title="导出 Markdown" aria-label="导出 Markdown">${icon("download", 17)}</button>
        ${isArchived
          ? `<button class="icon-button" data-restore-note title="恢复" aria-label="恢复">${icon("archive-restore", 17)}</button><button class="icon-button danger-icon" data-delete-note title="永久删除" aria-label="永久删除">${icon("trash-2", 17)}</button>`
          : `<button class="icon-button" data-archive-note title="归档" aria-label="归档">${icon("archive", 17)}</button>`}
      </div>
    </div>
    <div class="editor-meta">
      <input id="noteTitle" class="title-input" value="${escapeHtml(note.title)}" maxlength="120" aria-label="手记标题" ${isArchived ? "disabled" : ""} />
      <div class="meta-row">
        <label><span>领域</span><select id="noteDomain" ${isArchived ? "disabled" : ""}>${DOMAINS.map((domain) => `<option value="${domain.id}" ${note.domain === domain.id ? "selected" : ""}>${domain.name}</option>`).join("")}</select></label>
        <label class="tags-label"><span>标签</span><input id="noteTags" value="${escapeHtml((note.tags || []).join(", "))}" placeholder="用逗号分隔" ${isArchived ? "disabled" : ""} /></label>
      </div>
    </div>
    <div class="format-toolbar ${state.editorMode === "preview" || isArchived ? "hidden" : ""}">
      <button data-format="bold" title="加粗" aria-label="加粗"><strong>B</strong></button>
      <button data-format="italic" title="斜体" aria-label="斜体"><em>I</em></button>
      <button data-format="heading" title="标题" aria-label="标题">${icon("heading-2", 16)}</button>
      <button data-format="quote" title="引用" aria-label="引用">${icon("quote", 16)}</button>
      <button data-format="list" title="列表" aria-label="列表">${icon("list", 16)}</button>
      <span></span>
      <button data-attach title="插入图片" aria-label="插入图片">${icon("image-plus", 16)}</button>
      <input id="attachmentInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
    </div>
    <div class="editor-body ${state.editorMode === "preview" ? "preview-mode" : "write-mode"}">
      <textarea id="noteBody" aria-label="Markdown 正文" spellcheck="true" ${state.editorMode === "preview" || isArchived ? "hidden" : ""}>${escapeHtml(note.body)}</textarea>
      <article id="notePreview" class="markdown-preview" ${state.editorMode === "write" ? "hidden" : ""}>${preview}</article>
    </div>`;
}

function renderDestination() {
  if (state.view === "projects") return renderProjects();
  if (state.view === "collections") return renderCollections();
  return renderHelpers();
}

function renderProjects() {
  const projects = state.site?.projects || [];
  return `
    <section class="room-page scenic-room projects-room">
      <div class="room-backdrop" aria-hidden="true"></div><div class="paper-grain" aria-hidden="true"></div>
      ${roomHeader({ kicker: `东方之森 · PROJECTS ${projects.length}`, title: "项目工坊", iconName: "trees" })}
      <div class="destination-panel project-panel">
        <div class="section-intro">
          <span>02 / PROJECTS</span>
          <div><h2>项目不是截图，是一段可以复盘的旅程。</h2><p>记录为什么开始、做了什么、现在走到哪里，以及下一步仍想解决的问题。</p></div>
        </div>
        ${projects.length ? `<div class="project-grid">${projects.map((project, index) => {
          const projectUrl = safeExternalUrl(project.url);
          return `
          <article class="project-card">
            <span>${String(index + 1).padStart(2, "0")}</span>
            <div>
              <small>${escapeHtml(project.status || "PROJECT")} · ${escapeHtml(project.year || "")}</small>
              <h2>${escapeHtml(project.name)}</h2>
              <p>${escapeHtml(project.description || "")}</p>
              <ul>${(project.highlights || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
              <div class="project-tech">${(project.technologies || []).map((tech) => `<em>${escapeHtml(tech)}</em>`).join("")}</div>
            </div>
            ${projectUrl ? `<a class="project-link" href="${escapeHtml(projectUrl)}" target="_blank" rel="noopener noreferrer" aria-label="打开 ${escapeHtml(project.name)}">${icon("arrow-up-right")}</a>` : `<span class="project-status-dot" title="项目记录整理中"></span>`}
          </article>`;
        }).join("")}</div>` : renderScenicEmpty("hammer", "工坊还没有开工", "第一个个人项目会在这里亮起灯。")}
      </div>
    </section>`;
}

function renderCollections() {
  const solutions = (state.site?.solutions || []).filter((solution) => `${solution.title} ${solution.summary} ${solution.problem} ${(solution.tags || []).join(" ")}`.toLowerCase().includes(state.resourceQuery.toLowerCase()));
  return `
    <section class="room-page scenic-room collections-room">
      <div class="room-backdrop" aria-hidden="true"></div><div class="paper-grain" aria-hidden="true"></div>
      ${roomHeader({ kicker: `八原夜宴 · SOLUTIONS ${solutions.length}`, title: "问题解决站", iconName: "route", actions: `<label class="header-search">${icon("search", 15)}<input id="resourceSearch" value="${escapeHtml(state.resourceQuery)}" placeholder="搜索问题或标签" /></label>` })}
      <div class="destination-panel solution-panel">
        <div class="section-intro">
          <span>03 / SOLUTIONS</span>
          <div><h2>保留解法，也保留当时为什么会卡住。</h2><p>每条记录都包含问题、处理思路和结果，方便未来复用，而不是重新踩一遍。</p></div>
        </div>
        ${solutions.length ? `<div class="solution-grid">${solutions.map((solution, index) => `
          <article class="solution-card">
            <header><span>${String(index + 1).padStart(2, "0")}</span><time>${escapeHtml(solution.date || "")}</time></header>
            <h2>${escapeHtml(solution.title)}</h2>
            <p>${escapeHtml(solution.summary || "")}</p>
            <dl><div><dt>问题</dt><dd>${escapeHtml(solution.problem || "")}</dd></div><div><dt>结果</dt><dd>${escapeHtml(solution.outcome || "")}</dd></div></dl>
            <footer>${(solution.tags || []).map((tag) => `<em>#${escapeHtml(tag)}</em>`).join("")}</footer>
          </article>`).join("")}</div>` : renderScenicEmpty("route", "还没有问题记录", "下一次解决棘手问题时，把过程和结果一起留下。")}
      </div>
    </section>`;
}

function renderHelpers() {
  const resources = (state.site?.resources || []).filter((resource) => `${resource.title} ${resource.description} ${resource.type} ${resource.note}`.toLowerCase().includes(state.helperQuery.toLowerCase()));
  return `
    <section class="room-page scenic-room helpers-room">
      <div class="room-backdrop" aria-hidden="true"></div><div class="paper-grain" aria-hidden="true"></div>
      ${roomHeader({ kicker: `山里的家 · SKILLS & GIT ${resources.length}`, title: "资源中心", iconName: "sparkles", actions: `<label class="header-search">${icon("search", 15)}<input id="helperSearch" value="${escapeHtml(state.helperQuery)}" placeholder="搜索 Skill 或仓库" /></label>` })}
      <div class="destination-panel helpers-panel">
        <div class="section-intro">
          <span>04 / LIBRARY</span>
          <div><h2>只留下真正用过、愿意再次打开的东西。</h2><p>Skill、Git 仓库和工具都附带一句“为什么值得留”，让收藏不再变成墓地。</p></div>
        </div>
        ${resources.length ? `<div class="helper-grid">${resources.map((resource) => {
          const resourceUrl = safeExternalUrl(resource.url);
          return `
          <article class="helper-card">
            <span class="helper-glyph">${resource.type === "git" ? icon("github", 24) : icon("sparkles", 24)}</span>
            <div><small>${escapeHtml(resource.note || resource.type || "RESOURCE")}</small><h2>${escapeHtml(resource.title)}</h2><p>${escapeHtml(resource.description || "")}</p></div>
            ${resourceUrl ? `<div class="resource-actions"><button class="icon-button" data-copy-url="${escapeHtml(resourceUrl)}" title="复制地址" aria-label="复制地址">${icon("copy", 15)}</button><a class="secondary-button" href="${escapeHtml(resourceUrl)}" target="_blank" rel="noopener noreferrer">${icon("arrow-up-right", 15)}<span>打开</span></a></div>` : `<span class="local-resource-label">LOCAL</span>`}
          </article>`;
        }).join("")}</div>` : renderScenicEmpty("scroll-text", "书架暂时空白", "把真正好用的 Skill、工具或 Git 地址放到这里。")}
      </div>
    </section>`;
}

function renderScenicEmpty(iconName, title, body) {
  return `<div class="scenic-empty"><span>${icon(iconName, 28)}</span><div><small>QUIET FOR NOW</small><h2>${title}</h2><p>${body}</p></div><i class="paper-spirit" aria-hidden="true"></i></div>`;
}

async function navigate(view, { historyMode = "push", animate = true } = {}) {
  if (["studio", "inbox"].includes(view) && !state.localAvailable) {
    showToast("写作台只在本机工作台中开放");
    return;
  }
  if (["studio", "inbox"].includes(view)) await ensureMarkdownRuntime();
  if (state.saving) await saveCurrentNote();
  const fromMap = state.view === "map" && view !== "map";
  const destination = LOCATIONS.find((location) => location.id === view);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fullRitual = animate && fromMap && destination && !visitedDestinations.has(view);
  const useTransition = animate && state.view !== view;
  if (useTransition) transitionVeil.className = `transition-veil active ${fullRitual ? "name-ritual" : "quiet-return"}`;
  if (fullRitual) {
    transitionVeil.style.setProperty("--ritual-scene", `url('${destination.scene}')`);
    transitionVeil.querySelector("[data-ritual-name]").textContent = destination.trueName;
    transitionVeil.querySelector("[data-ritual-place]").textContent = destination.place;
    transitionVeil.querySelector("[data-ritual-character]").src = destination.character;
    await new Promise((resolve) => window.setTimeout(resolve, reduceMotion ? 20 : 720));
    transitionVeil.classList.add("release");
    await new Promise((resolve) => window.setTimeout(resolve, reduceMotion ? 20 : 980));
    rememberDestination(view);
  } else if (useTransition) {
    await new Promise((resolve) => window.setTimeout(resolve, reduceMotion ? 20 : 220));
  }
  state.view = view;
  state.publicNote = null;
  state.selected = null;
  state.editorMode = "write";
  if (["studio", "inbox"].includes(view)) {
    if (view === "inbox") {
      state.filters.domain = "";
      state.filters.favorite = false;
    }
    await loadNotes({ keepSelection: false });
  }
  render();
  if (historyMode !== "none") syncHistory(historyMode);
  window.scrollTo({ top: 0, behavior: "instant" });
  if (!useTransition) return;
  transitionVeil.classList.add("depart");
  window.setTimeout(() => {
    transitionVeil.className = "transition-veil";
    transitionVeil.removeAttribute("style");
  }, reduceMotion ? 20 : (fullRitual ? 620 : 220));
}

async function refreshAll() {
  state.site = await loadPublicSite();
  if (state.localAvailable) {
    [state.dashboard, state.overview] = await Promise.all([api("/api/dashboard?refresh=1"), api("/api/notebook/overview")]);
  }
  if (["studio", "inbox"].includes(state.view)) await loadNotes();
  render();
  showToast("山风带回了最新记录");
}

async function createNote() {
  const domain = state.view === "inbox" ? "inbox" : state.filters.domain || "journal";
  const note = await api("/api/notebook/notes", { method: "POST", body: JSON.stringify({ title: "未命名手记", domain, body: "" }) });
  state.selected = note;
  state.filters.archived = false;
  await loadNotes();
  render();
  document.querySelector("#noteTitle")?.select();
}

async function selectNote(id) {
  if (state.saving) await saveCurrentNote();
  await ensureMarkdownRuntime();
  state.selected = await api(`/api/notebook/notes/${encodeURIComponent(id)}`);
  state.editorMode = state.selected.archived ? "preview" : "write";
  render();
}

function currentPayload() {
  if (!state.selected) return null;
  return {
    title: document.querySelector("#noteTitle")?.value ?? state.selected.title,
    domain: document.querySelector("#noteDomain")?.value ?? state.selected.domain,
    tags: document.querySelector("#noteTags")?.value ?? state.selected.tags,
    body: document.querySelector("#noteBody")?.value ?? state.selected.body,
    favorite: state.selected.favorite,
    published: state.selected.published
  };
}

function setSaveStatus(text, active = false) {
  const element = document.querySelector("#saveStatus");
  if (!element) return;
  element.textContent = text;
  element.classList.toggle("saving", active);
}

function scheduleSave() {
  if (!state.selected || state.selected.archived) return;
  state.saving = true;
  setSaveStatus("等待保存", true);
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveCurrentNote, 800);
}

async function saveCurrentNote() {
  window.clearTimeout(saveTimer);
  if (!state.selected || state.selected.archived || !state.saving) return;
  setSaveStatus("保存中", true);
  try {
    state.selected = await api(`/api/notebook/notes/${encodeURIComponent(state.selected.id)}`, { method: "PUT", body: JSON.stringify(currentPayload()) });
    state.saving = false;
    setSaveStatus("已保存");
    const [notesResult, overview] = await Promise.all([
      api(`/api/notebook/notes?${notebookQuery()}`),
      api("/api/notebook/overview")
    ]);
    state.notes = notesResult.notes || [];
    state.overview = overview;
  } catch (error) {
    setSaveStatus("保存失败", true);
    showToast(error.message, "error");
  }
}

function updatePreview() {
  const body = document.querySelector("#noteBody")?.value ?? state.selected?.body ?? "";
  const preview = document.querySelector("#notePreview");
  if (preview) preview.innerHTML = renderMarkdown(body);
}

function wrapSelection(kind) {
  const textarea = document.querySelector("#noteBody");
  if (!textarea) return;
  const map = {
    bold: ["**", "**"],
    italic: ["_", "_"],
    heading: ["## ", ""],
    quote: ["> ", ""],
    list: ["- ", ""]
  };
  const [before, after] = map[kind] || ["", ""];
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = textarea.value.slice(start, end);
  textarea.setRangeText(`${before}${selected}${after}`, start, end, "end");
  textarea.focus();
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

async function handleAttachment(file) {
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) return showToast("图片不能超过 8 MB", "error");
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const result = await api("/api/notebook/attachments", { method: "POST", body: JSON.stringify({ name: file.name, mime: file.type, base64 }) });
  const textarea = document.querySelector("#noteBody");
  const markdown = `\n![${file.name.replace(/[\[\]]/g, "")}](${result.url})\n`;
  textarea.setRangeText(markdown, textarea.selectionStart, textarea.selectionEnd, "end");
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  showToast("图片已留在本地手记中");
}

async function quickCapture(value) {
  const body = String(value || "").trim();
  if (!body) return;
  const title = body.split(/\r?\n/)[0].slice(0, 32);
  await api("/api/notebook/quick", { method: "POST", body: JSON.stringify({ title, body }) });
  state.overview = await api("/api/notebook/overview");
  render();
  showToast("已送进妖怪邮驿");
}

async function openCodex() {
  const prompt = state.selected
    ? `继续整理我的手记《${state.selected.title}》。当前内容：\n\n${state.selected.body.slice(0, 2400)}`
    : "陪我整理山间异闻手记，先询问我今天想记录什么。";
  const result = await api("/api/notebook/codex", { method: "POST", body: JSON.stringify({ prompt }) });
  if (result.action === "copy-prompt") {
    await navigator.clipboard.writeText(result.prompt);
    showToast("提示词已复制，可以交给 Codex");
  } else showToast("已唤起 Codex");
}

function downloadMarkdown(result) {
  const blob = new Blob([result.content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = result.fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function refreshNotebookView() {
  await loadNotes();
  render();
}

app.addEventListener("submit", async (event) => {
  if (event.target.id !== "quickForm") return;
  event.preventDefault();
  const input = event.target.querySelector("#quickInput");
  try { await quickCapture(input.value); }
  catch (error) { showToast(error.message, "error"); }
});

function setActiveMapLocation(location = "") {
  const world = app.querySelector(".map-world");
  if (!world) return;
  if (location) world.dataset.activeLocation = location;
  else delete world.dataset.activeLocation;
}

app.addEventListener("pointerover", (event) => {
  const hotspot = event.target.closest(".rural-hotspot");
  if (!hotspot || hotspot.contains(event.relatedTarget)) return;
  setActiveMapLocation(hotspot.dataset.location);
});

app.addEventListener("pointerout", (event) => {
  const hotspot = event.target.closest(".rural-hotspot");
  if (!hotspot || hotspot.contains(event.relatedTarget)) return;
  setActiveMapLocation();
});

app.addEventListener("focusin", (event) => {
  const hotspot = event.target.closest(".rural-hotspot");
  if (hotspot) setActiveMapLocation(hotspot.dataset.location);
});

app.addEventListener("focusout", (event) => {
  if (!event.target.closest(".rural-hotspot")) return;
  const nextHotspot = event.relatedTarget?.closest?.(".rural-hotspot");
  setActiveMapLocation(nextHotspot?.dataset.location || "");
});

app.addEventListener("click", async (event) => {
  const target = event.target.closest("button, a");
  if (!target) return;
  try {
    if (target.dataset.go) return await navigate(target.dataset.go);
    if (target.hasAttribute("data-back-map")) return await navigate("map");
    if (target.hasAttribute("data-retry")) return await loadInitial();
    if (target.hasAttribute("data-refresh")) return await refreshAll();
    if (target.hasAttribute("data-new-note")) return await createNote();
    if (target.dataset.noteId) return await selectNote(target.dataset.noteId);
    if (target.dataset.openPublicNote) {
      state.publicNote = await resolvePublicNote(target.dataset.openPublicNote);
      if (!state.publicNote) return showToast("这篇公开手记暂时无法打开", "error");
      await ensureMarkdownRuntime();
      syncHistory();
      return render();
    }
    if (target.hasAttribute("data-close-public-note")) {
      state.publicNote = null;
      syncHistory();
      return render();
    }
    if (target.hasAttribute("data-refresh-notes")) return await refreshNotebookView();
    if (target.hasAttribute("data-filter-all")) {
      state.filters = { query: state.filters.query, domain: "", tag: "", favorite: false, archived: false };
      return await refreshNotebookView();
    }
    if (target.hasAttribute("data-filter-favorite")) {
      state.filters.favorite = !state.filters.favorite;
      state.filters.archived = false;
      return await refreshNotebookView();
    }
    if (target.hasAttribute("data-filter-archived")) {
      state.filters.archived = !state.filters.archived;
      state.filters.favorite = false;
      return await refreshNotebookView();
    }
    if (target.dataset.filterDomain) {
      state.filters.domain = state.filters.domain === target.dataset.filterDomain ? "" : target.dataset.filterDomain;
      state.filters.archived = false;
      return await refreshNotebookView();
    }
    if (target.dataset.filterTag) {
      state.filters.tag = state.filters.tag === target.dataset.filterTag ? "" : target.dataset.filterTag;
      return await refreshNotebookView();
    }
    if (target.dataset.editorMode) {
      state.editorMode = target.dataset.editorMode;
      return render();
    }
    if (target.dataset.format) return wrapSelection(target.dataset.format);
    if (target.hasAttribute("data-attach")) return document.querySelector("#attachmentInput")?.click();
    if (target.hasAttribute("data-toggle-favorite")) {
      state.selected.favorite = !state.selected.favorite;
      state.saving = true;
      await saveCurrentNote();
      return render();
    }
    if (target.hasAttribute("data-toggle-published")) {
      state.selected.published = !state.selected.published;
      state.saving = true;
      await saveCurrentNote();
      [state.site, state.overview] = await Promise.all([api("/api/site"), api("/api/notebook/overview")]);
      render();
      return showToast(state.selected.published ? "已加入公开书架" : "已从公开书架撤下");
    }
    if (target.hasAttribute("data-duplicate-note")) {
      state.selected = await api(`/api/notebook/notes/${state.selected.id}/duplicate`, { method: "POST", body: "{}" });
      await loadNotes();
      render();
      return showToast("已复制一篇手记");
    }
    if (target.hasAttribute("data-export-note")) {
      const result = await api(`/api/notebook/notes/${state.selected.id}/export`, { method: "POST", body: "{}" });
      downloadMarkdown(result);
      return showToast("Markdown 已导出到本地");
    }
    if (target.hasAttribute("data-archive-note")) {
      await api(`/api/notebook/notes/${state.selected.id}/archive`, { method: "POST", body: "{}" });
      await loadNotes({ keepSelection: false });
      render();
      return showToast("手记已放入归档卷");
    }
    if (target.hasAttribute("data-restore-note")) {
      await api(`/api/notebook/notes/${state.selected.id}/restore`, { method: "POST", body: "{}" });
      state.filters.archived = true;
      await loadNotes({ keepSelection: false });
      render();
      return showToast("手记已恢复");
    }
    if (target.hasAttribute("data-delete-note")) {
      confirmInput.value = "";
      confirmMessage.textContent = `此操作不可恢复。请输入“${state.selected.title}”。`;
      return confirmDialog.showModal();
    }
    if (target.hasAttribute("data-open-codex")) return await openCodex();
    if (target.dataset.openProject) {
      await api("/api/open", { method: "POST", body: JSON.stringify({ vibeProjectId: target.dataset.openProject }) });
      return showToast("正在打开项目");
    }
    if (target.dataset.startSkill) {
      const result = await api("/api/agent/new-with-skill", { method: "POST", body: JSON.stringify({ path: target.dataset.startSkill }) });
      if (result.action === "copy-prompt") await navigator.clipboard.writeText(result.prompt);
      return showToast(result.action === "copy-prompt" ? "提示词已复制" : "Helper 已唤起");
    }
    if (target.dataset.copyUrl) {
      await navigator.clipboard.writeText(target.dataset.copyUrl);
      return showToast("地址已复制");
    }
    if (target.dataset.resourceId) {
      api("/api/resources/visit", {
        method: "POST",
        body: JSON.stringify({ id: target.dataset.resourceId })
      }).catch(() => {});
    }
  } catch (error) {
    showToast(error.message, "error");
  }
});

app.addEventListener("input", (event) => {
  if (event.target.id === "noteSearch") {
    state.filters.query = event.target.value;
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => refreshNotebookView().catch((error) => showToast(error.message, "error")), 250);
    return;
  }
  if (event.target.id === "resourceSearch") {
    state.resourceQuery = event.target.value;
    render();
    document.querySelector("#resourceSearch")?.focus();
    return;
  }
  if (event.target.id === "publicNoteSearch") {
    state.publicNoteQuery = event.target.value;
    render();
    document.querySelector("#publicNoteSearch")?.focus();
    return;
  }
  if (event.target.id === "helperSearch") {
    state.helperQuery = event.target.value;
    render();
    document.querySelector("#helperSearch")?.focus();
    return;
  }
  if (["noteTitle", "noteTags", "noteBody"].includes(event.target.id)) {
    if (event.target.id === "noteTitle") state.selected.title = event.target.value;
    if (event.target.id === "noteTags") state.selected.tags = event.target.value.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean);
    if (event.target.id === "noteBody") state.selected.body = event.target.value;
    updatePreview();
    scheduleSave();
  }
});

app.addEventListener("change", (event) => {
  if (event.target.id === "noteDomain") {
    state.selected.domain = event.target.value;
    scheduleSave();
  }
  if (event.target.id === "attachmentInput") {
    handleAttachment(event.target.files?.[0]).catch((error) => showToast(error.message, "error"));
  }
});

confirmDeleteBtn.addEventListener("click", async () => {
  try {
    await api(`/api/notebook/notes/${state.selected.id}`, { method: "DELETE", body: JSON.stringify({ confirmation: confirmInput.value }) });
    confirmDialog.close();
    state.selected = null;
    await loadNotes({ keepSelection: false });
    render();
    showToast("手记已永久删除");
  } catch (error) {
    showToast(error.message, "error");
    confirmInput.focus();
  }
});

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    state.saving = true;
    saveCurrentNote().then(() => showToast("手记已保存")).catch((error) => showToast(error.message, "error"));
  }
  if (event.key === "Escape" && confirmDialog.open) confirmDialog.close();
});

window.addEventListener("popstate", async () => {
  try {
    if (state.saving) await saveCurrentNote();
    await restoreRouteFromLocation();
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  } catch (error) {
    showToast(error.message, "error");
  }
});

loadInitial();
