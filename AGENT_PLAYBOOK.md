# Agent Playbook: Build a Personal AI Workbench

Follow these phases in order. This playbook works with Codex, Claude Code, Cursor, Windsurf and other local agents.

## Phase 0 — Agent and permission preflight

Ask which Agent and application the user uses. Confirm project, knowledge, Skill/rule and readable session directories. Show every resolved path and obtain approval before scanning. Save the answers as `onboarding/environment.json` from `examples/environment.example.json`. Use prompt-copy fallback when the selected Agent has no tested conversation deep link.

## Phase 1 — Read-only discovery

Run `node scripts/scan-local.mjs --config onboarding/environment.json` with user-approved roots. Explain that the report remains local. Do not scan secrets or arbitrary document bodies.

## Phase 2 — Recommendations

Analyze `onboarding/scan-report.json` and write `onboarding/recommendations.md`. Recommend 4–8 durable work domains, their repeatable stages, long-term entry points, project links, Skill categories, starred Skills and unresolved links.

Treat scanner matches as hypotheses. Do not modify the dashboard.

## Phase 3 — Discussion

Discuss one domain at a time. Ask which outcomes matter, which entry points are durable, and which names feel natural. Keep a draft `onboarding/proposal.json` following `examples/proposal.example.json`.

Keep these values until the user approves the complete proposal:

```json
{ "status": "draft", "approvedByUser": false }
```

## Phase 4 — Approval gate

Show the final outline: map destinations, workflows and stages, assets, project cards, Skill categories, star protections, visual direction and unresolved links. Ask for explicit approval of the full proposal.

Only after approval, set `status` to `approved`, set `approvedByUser` to `true`, and run:

```bash
node scripts/apply-proposal.mjs onboarding/proposal.json --confirmed
```

Never infer approval or bypass the command's confirmation gate.

## Phase 5 — Frontend and links

After content is approved, adapt labels and visuals. Preserve the paper-name transition, Back to Map behavior, filters and data-driven rendering. Use only authorized images.

Synchronize and validate:

- absolute local project and knowledge-base paths;
- local web app URLs;
- public live URLs;
- GitHub repositories;
- supported Agent conversation identifiers, URLs and titles;
- the approved default Agent application and fallback behavior;
- Resource Center bookmarks;
- starred Skill directory paths.

Run `node scripts/validate-workbench.mjs`, `npm test`, start the server and visually inspect every page. Report missing links instead of inventing replacements.

Never delete, move, archive or rename the user's source projects or Skills during onboarding.

## Phase 6 — Optional browser entry

After verification, ask whether the user wants the workbench as a browser new-tab page, startup/home page, bookmark, or not at all. Wait for a choice. Use the bundled `chrome-newtab-extension/` for a Chromium new-tab page and let the user approve installation in the browser. Explain that the local URL requires the server to be running, and request separate consent before configuring automatic startup.
