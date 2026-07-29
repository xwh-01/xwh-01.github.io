const DAY_MS = 86_400_000;

export function ageInDays(value, now = new Date()) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / DAY_MS));
}

export function classifySkillLifecycle(lastUsedAt, now = new Date(), override = {}) {
  const forced = override.lifecycle;
  if (forced === "core") {
    return { id: "core", label: "核心", days: ageInDays(lastUsedAt, now), actionable: false };
  }
  if (forced === "archive") {
    return { id: "archive", label: "待归档", days: ageInDays(lastUsedAt, now), actionable: true };
  }

  const days = ageInDays(lastUsedAt, now);
  if (days === null) {
    return { id: "unobserved", label: "未观察", days: null, actionable: false };
  }
  if (days !== null && days <= 30) {
    return { id: "active", label: "活跃", days, actionable: false };
  }
  if (days !== null && days <= 90) {
    return { id: "low", label: "低频", days, actionable: false };
  }
  return { id: "archive", label: "待归档", days, actionable: true };
}

export function computeAssetState(asset, activity = {}, now = new Date(), meta = {}) {
  const entry = asset.path || asset.url;
  if (!entry || meta.exists === false) {
    return { id: "missing", label: "待补入口", days: null, actionable: true };
  }

  const baseline = activity.lastOpenedAt || meta.modifiedAt || null;
  const days = ageInDays(baseline, now);
  if (days === null || days > Number(asset.cadenceDays || 30)) {
    return { id: "revisit", label: "需要回访", days, actionable: true };
  }
  return { id: "current", label: "近期活跃", days, actionable: false };
}

function normalizedTokens(value) {
  return new Set(
    String(value || "")
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
      .split(/\s+/)
      .filter((token) => token.length > 2)
  );
}

function overlapScore(left, right) {
  const a = normalizedTokens(left);
  const b = normalizedTokens(right);
  if (!a.size || !b.size) return 0;
  const intersection = [...a].filter((token) => b.has(token)).length;
  return intersection / Math.min(a.size, b.size);
}

export function findDuplicateGroups(skills) {
  const groups = [];
  const byName = new Map();
  for (const skill of skills) {
    const key = String(skill.name || "").toLowerCase();
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(skill);
  }
  for (const [name, items] of byName) {
    if (items.length > 1) groups.push({ id: `same:${name}`, kind: "same-name", score: 1, skills: items });
  }

  const alreadyGrouped = new Set(groups.flatMap((group) => group.skills.map((skill) => skill.path)));
  for (let index = 0; index < skills.length; index += 1) {
    const left = skills[index];
    if (alreadyGrouped.has(left.path)) continue;
    for (let other = index + 1; other < skills.length; other += 1) {
      const right = skills[other];
      if (alreadyGrouped.has(right.path)) continue;
      const score = overlapScore(
        `${left.name} ${left.description}`,
        `${right.name} ${right.description}`
      );
      if (score >= 0.82) {
        groups.push({
          id: `similar:${index}:${other}`,
          kind: "similar-purpose",
          score: Number(score.toFixed(2)),
          skills: [left, right]
        });
        alreadyGrouped.add(left.path);
        alreadyGrouped.add(right.path);
        break;
      }
    }
  }
  return groups;
}

export function pickWorkflow(skill, workflows, override = {}) {
  if (override.workflowId) return override.workflowId;
  const haystack = `${skill.name || ""} ${skill.description || ""}`.toLowerCase();
  let winner = null;
  let bestScore = 0;
  for (const workflow of workflows) {
    const score = (workflow.keywords || []).reduce(
      (total, keyword) => total + (haystack.includes(String(keyword).toLowerCase()) ? 1 : 0),
      0
    );
    if (score > bestScore) {
      bestScore = score;
      winner = workflow.id;
    }
  }
  return winner || "agent-system";
}

export function pickSkillCategory(skill, categories, override = {}) {
  if (override.categoryId) return override.categoryId;
  const name = String(skill.name || "").toLowerCase();
  const haystack = `${skill.name || ""} ${skill.description || ""}`.toLowerCase();
  let winner = categories.find((category) => category.fallback)?.id || categories.at(-1)?.id || "uncategorized";
  let bestScore = 0;
  for (const category of categories) {
    let score = 0;
    for (const keyword of category.nameKeywords || []) {
      if (name.includes(String(keyword).toLowerCase())) score += 6;
    }
    for (const keyword of category.keywords || []) {
      if (haystack.includes(String(keyword).toLowerCase())) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      winner = category.id;
    }
  }
  return winner;
}

export function isSkillProtected(skill) {
  return Boolean(skill?.starred || skill?.lifecycle?.id === "core");
}
