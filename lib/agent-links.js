const unsafeProtocols = new Set(["data:", "file:", "javascript:", "vbscript:"]);

function expandTemplate(template, values) {
  const source = String(template || "").trim();
  if (!source) return null;
  const target = source.replace(/\{(id|prompt)\}/g, (_, key) => encodeURIComponent(String(values[key] || "")));
  let parsed;
  try { parsed = new URL(target); } catch { throw new Error("Agent link template did not produce a valid URL."); }
  if (unsafeProtocols.has(parsed.protocol)) throw new Error(`Unsafe Agent link protocol: ${parsed.protocol}`);
  return parsed.toString();
}

export function skillPrompt(skillName) {
  const name = String(skillName || "").trim();
  if (!name) throw new Error("Skill name is required.");
  return `Use the ${name} Skill to help with my next request.`;
}

export function threadPrompt(thread) {
  const title = String(thread?.title || "this saved conversation").trim();
  return `Continue the work from “${title}”. Ask me for any context that cannot be recovered safely.`;
}

export function buildAgentThreadTarget(agent, thread) {
  if (thread?.url) return expandTemplate(thread.url, { id: thread.id });
  const template = agent?.threadUrlTemplate || (agent?.id === "codex" ? "codex://threads/{id}" : "");
  return expandTemplate(template, { id: thread?.id });
}

export function buildAgentNewConversationTarget(agent, prompt) {
  const template = agent?.newConversationUrlTemplate || (agent?.id === "codex" ? "codex://new?prompt={prompt}" : "");
  return expandTemplate(template, { prompt });
}
