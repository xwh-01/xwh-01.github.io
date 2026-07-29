function userTextFromItem(item) {
  const payload = item?.payload || {};
  const texts = [];
  const collectContent = (content) => {
    if (typeof content === "string") texts.push(content);
    if (Array.isArray(content)) {
      for (const part of content) if (typeof part === "string") texts.push(part); else if (part?.text) texts.push(part.text);
    }
  };
  if (item?.type === "response_item" && payload.type === "message" && payload.role === "user") {
    for (const part of payload.content || []) {
      if (["input_text", "text"].includes(part?.type) && part.text) texts.push(part.text);
    }
  }
  if (item?.type === "event_msg" && payload.type === "user_message") {
    if (typeof payload.message === "string") texts.push(payload.message);
    if (Array.isArray(payload.message)) {
      for (const part of payload.message) if (part?.text) texts.push(part.text);
    }
  }
  for (const message of [item, payload, item?.message, payload?.message]) {
    if (message?.role === "user") collectContent(message.content);
  }
  return texts;
}

export function cleanConversationText(value) {
  const clean = String(value || "")
    .replace(/<environment_context>[\s\S]*?<\/environment_context>/gi, " ")
    .replace(/<in-app-browser-context\b[^>]*>[\s\S]*?<\/in-app-browser-context>/gi, " ")
    .replace(/^\s*#\s*Context from my IDE setup:[\s\S]*?(?=\n\s*##\s*My request for Codex:|(?![\s\S]))/gim, " ")
    .replace(/^\s*#\s*Files mentioned by the user:[\s\S]*?(?=\n\s*##\s*My request for Codex:|(?![\s\S]))/gim, " ")
    .replace(/^\s*##\s*My request for Codex:\s*/gim, "")
    .replace(/<image\b[^>]*>[\s\S]*?<\/image>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/^(?:#\s*AGENTS\.md instructions|<recommended_plugins>|<permissions instructions>|<app-context>)/i.test(clean)) return "";
  return clean;
}

function isConversationTitleCandidate(value) {
  const clean = String(value || "").trim();
  if (!clean) return false;
  if (/^(?:#{1,6}\s*)?(?:codex-clipboard-|open tabs:|context from my ide setup|files mentioned by the user)/i.test(clean)) return false;
  if (/^(?:\/|~\/|[A-Za-z]:\\)[^\s]+$/.test(clean)) return false;
  if (/^(?:[0-9a-f]{8}-[0-9a-f-]{27,}|[A-Za-z0-9_-]{24,})$/i.test(clean)) return false;
  if (/^#{1,6}\s+.*\.(?:png|jpe?g|gif|webp|svg|pdf|json|md|txt|html?)\s*:/i.test(clean)) return false;
  return /[\p{L}\p{N}]/u.test(clean);
}

function conciseTitle(value) {
  const clean = cleanConversationText(value)
    .replace(/^#{1,6}\s+/, "")
    .replace(/\*\*|__|~~|`/g, "")
    .trim();
  if (!clean) return "未命名 Agent 对话";
  const sentence = clean.match(/^.{1,68}?(?:[。！？]|$)/u)?.[0] || clean.slice(0, 68);
  return sentence.length < clean.length && !/[。！？]$/u.test(sentence) ? `${sentence}…` : sentence;
}

export function extractSessionRecord(jsonl, modifiedAt, file = "") {
  let meta = null;
  const messages = [];
  const seen = new Set();
  for (const line of String(jsonl || "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const item = JSON.parse(line);
      if (item.type === "session_meta") meta ||= item.payload || {};
      if (!meta && (item.sessionId || item.session_id || item.cwd)) {
        meta = {
          id: item.sessionId || item.session_id || item.id,
          cwd: item.cwd,
          timestamp: item.timestamp
        };
      }
      for (const raw of userTextFromItem(item)) {
        const clean = cleanConversationText(raw);
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          messages.push(clean);
        }
      }
    } catch {
      // A bounded snapshot can contain an incomplete line at the join point.
    }
  }
  const fallbackId = String(file).match(/[0-9a-f]{8}-[0-9a-f-]{27,}/i)?.[0] || null;
  const id = meta?.id || fallbackId;
  if (!id || !messages.length) return null;
  const createdAt = meta?.timestamp || modifiedAt;
  return {
    id,
    cwd: meta?.cwd || "",
    title: conciseTitle(messages.find(isConversationTitleCandidate) || ""),
    text: messages.join(" ").slice(0, 16_000),
    createdAt,
    updatedAt: modifiedAt || createdAt,
    file
  };
}

function includesKeyword(haystack, keyword) {
  const needle = String(keyword || "").trim().toLowerCase();
  return needle.length >= 2 && haystack.includes(needle);
}

function threadHaystack(thread) {
  return `${thread.title || ""} ${thread.cwd || ""}`.toLowerCase();
}

function workflowScore(workflow, thread) {
  const haystack = threadHaystack(thread);
  const title = String(thread.title || "").toLowerCase();
  let score = 0;
  for (const hint of workflow.pathHints || []) {
    if (String(thread.cwd || "").toLowerCase().includes(String(hint).toLowerCase())) score += 5;
  }
  for (const keyword of workflow.keywords || []) {
    if (includesKeyword(title, keyword)) score += 6;
    else if (includesKeyword(haystack, keyword)) score += 2;
  }
  for (const stage of workflow.stages || []) {
    for (const keyword of stage.keywords || []) if (includesKeyword(haystack, keyword)) score += 1;
  }
  for (const slot of workflow.fixedWindows || []) {
    for (const keyword of slot.keywords || []) if (includesKeyword(haystack, keyword)) score += 1;
  }
  return score;
}

function matchesKeywords(thread, keywords) {
  const haystack = threadHaystack(thread);
  return (keywords || []).some((keyword) => includesKeyword(haystack, keyword));
}

function monthKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function enrichWorkflowsWithThreads(workflows, threads, now = new Date()) {
  const assigned = new Map(workflows.map((workflow) => [workflow.id, []]));
  for (const thread of threads) {
    let winner = null;
    let best = 0;
    for (const workflow of workflows) {
      const score = workflowScore(workflow, thread);
      if (score > best) {
        best = score;
        winner = workflow;
      }
    }
    if (winner && best > 0) assigned.get(winner.id).push(thread);
  }

  const currentMonth = monthKey(now);
  return workflows.map((workflow) => {
    const candidates = (assigned.get(workflow.id) || [])
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    const stages = (workflow.stages || []).map((stage) => ({
      ...stage,
      latestThread: candidates.find((thread) => matchesKeywords(thread, stage.keywords))
        || candidates.find((thread) => thread.id === stage.seedThreadId)
        || null
    }));
    const fixedWindows = (workflow.fixedWindows || []).map((slot) => {
      const matching = candidates.filter((thread) => matchesKeywords(thread, slot.keywords));
      const current = matching.find((thread) => monthKey(thread.updatedAt) === currentMonth);
      const seed = candidates.find((thread) => thread.id === slot.seedThreadId);
      const thread = current || seed || matching[0] || null;
      return {
        ...slot,
        thread,
        monthKey: thread ? monthKey(thread.updatedAt) : currentMonth,
        isCurrentMonth: Boolean(thread && monthKey(thread.updatedAt) === currentMonth)
      };
    });
    return { ...workflow, latestThread: candidates[0] || null, stages, fixedWindows };
  });
}
