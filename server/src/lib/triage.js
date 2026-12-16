// Issue triage: labels, priority, duplicates and subtasks.
// Pure helpers live here so they can be unit tested without loading a model;
// functions that need embeddings take the vectors as arguments.

/** Dot product of two L2-normalised vectors. */
export function cosine(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export const LABELS = {
  bug: { color: "#ff5c7a", prototype: "something is broken, throws an error or exception, crashes, fails, gives the wrong result, stopped working after an update" },
  feature: { color: "#6e8bff", prototype: "add a new capability, support for something new, allow users to do something, a request for a new option or screen" },
  performance: { color: "#ffb547", prototype: "slow, takes too long to load, high latency, memory usage grows, laggy scrolling, needs to be faster" },
  security: { color: "#ff3b3b", prototype: "security vulnerability, data leak, authentication bypass, injection, exposed secret key, wrong permissions" },
  "ui/ux": { color: "#c77dff", prototype: "button alignment, layout, styling, dark mode, responsive design on mobile, accessibility, confusing user interface" },
  docs: { color: "#4dd4ac", prototype: "documentation, readme, explain how to set up, missing example, typo in the guide" },
  infra: { color: "#5ec8ff", prototype: "deployment, continuous integration pipeline, docker image, build fails, server configuration, database migration, monitoring" },
};

// Strong lexical cues nudge the embedding scores.
const CUES = {
  bug: /\b(bug|error|crash\w*|exception|fails?|failing|broken|doesn'?t work|not working|wrong|500|undefined|null)\b/i,
  feature: /\b(add|support|allow|let users|ability to|new|option|request|would be nice)\b/i,
  performance: /\b(slow|latency|lag\w*|memory|perf\w*|takes \d+|timeout|n\+1|cache)\b/i,
  security: /\b(secur\w*|vulnerab\w*|xss|csrf|injection|leak\w*|exposed?|token|secret|auth bypass|permission|rate limit\w*|brute force|password guessing)\b/i,
  "ui/ux": /\b(ui|ux|button|layout|css|style|dark mode|mobile|responsive|align\w*|a11y|accessib\w*|contrast)\b/i,
  docs: /\b(docs?|documentation|readme|guide|tutorial|typo|example)\b/i,
  infra: /\b(deploy\w*|ci|pipeline|docker|build|kubernetes|k8s|migration|server config|env var|monitoring|logs?)\b/i,
};

export const PRIORITIES = ["urgent", "high", "medium", "low"];

/** Rule-based priority with a human-readable reason. */
export function priorityFor(text, labels = []) {
  const t = text.toLowerCase();
  const rules = [
    ["urgent", /\b(prod(uction)? (is )?(down|outage)|outage|data loss|lost data|all users|everyone|payments? (fail|broken|down)|can'?t (log ?in|sign ?in|checkout)|security (hole|breach)|leak\w* (tokens?|passwords?|keys?))\b/, "affects every user or risks data"],
    ["high", /\b(crash\w*|blocker|blocking|regression|broken|break(s|ing)?|fails?|500|server error|can'?t|cannot|leak\w*|vulnerab\w*|xss|injection)\b/, "breaks a core flow"],
    ["low", /\b(typo|nice to have|minor|cosmetic|someday|polish|tweak|slightly|small)\b/, "cosmetic or nice to have"],
  ];
  for (const [p, re, reason] of rules) if (re.test(t)) return { priority: p, reason };
  if (labels.includes("security")) return { priority: "high", reason: "security issues are never low priority" };
  if (labels.includes("docs")) return { priority: "low", reason: "documentation change" };
  return { priority: "medium", reason: "no urgency signals" };
}

/** Picks one or two labels from embedding similarities plus lexical cues. */
export function pickLabels(similarities, text) {
  const scored = Object.keys(LABELS)
    .map((label, i) => ({ label, score: similarities[i] + (CUES[label].test(text) ? 0.12 : 0) }))
    .sort((a, b) => b.score - a.score);
  const top = scored[0].score;
  return scored
    .filter((s, i) => i === 0 || (s.score >= Math.max(0.3, top - 0.05) && i < 2))
    .map((s) => ({ label: s.label, confidence: Math.round(Math.min(1, s.score) * 100) / 100 }));
}

/** Labels whose cue words appear in a search query ("slow" -> performance). */
export function labelsInQuery(query) {
  return Object.keys(CUES).filter((l) => l !== "feature" && CUES[l].test(query));
}

// all-MiniLM-L6-v2 puts paraphrases of the same issue around 0.6-0.8 and
// unrelated issues in the same product below ~0.5.
export const DUPLICATE_THRESHOLD = 0.6;

/** Existing issues that look like the same problem. */
export function findDuplicates(vector, issues, threshold = DUPLICATE_THRESHOLD) {
  return issues
    .filter((i) => i.embedding?.length)
    .map((i) => ({ id: String(i._id), number: i.number, title: i.title, column: i.column, similarity: Math.round(cosine(vector, i.embedding) * 100) / 100 }))
    .filter((d) => d.similarity >= threshold)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 3);
}

/** Subtasks from a bulleted description, or a sensible checklist for the label. */
export function suggestSubtasks(title, description = "", labels = []) {
  const bullets = description
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*(?:[-*•]|\d+[.)]|\[ \])\s+(.{3,120})$/)?.[1])
    .filter(Boolean);
  if (bullets.length >= 2) return bullets.slice(0, 8);
  const subject = title.replace(/[.?!]+$/, "");
  const templates = {
    bug: ["Reproduce it locally and note the exact steps", "Find the root cause", "Write a failing test that captures the bug", `Fix: ${subject}`, "Verify the fix on staging"],
    security: ["Confirm impact and who is affected", "Patch the vulnerability", "Add a regression test", "Rotate any exposed secrets", "Write a short incident note"],
    performance: ["Measure the current timing and set a target", "Profile to find the bottleneck", "Implement the optimisation", "Measure again and compare"],
    feature: ["Agree on the behaviour and edge cases", "Build the API endpoint", "Build the UI", "Add tests", "Update the docs"],
    "ui/ux": ["Mock up the change", "Implement the styles", "Check mobile and keyboard navigation", "Get design review"],
    docs: ["Draft the section", "Add a working example", "Ask a teammate to follow it from scratch"],
    infra: ["Write down the current setup", "Make the change in a branch", "Test the pipeline end to end", "Roll out and monitor"],
  };
  return templates[labels[0]] ?? templates.feature;
}

/** Fractional ranking: a new rank between two neighbours, so a move updates one document. */
export function rankBetween(before, after) {
  if (before == null && after == null) return 1000;
  if (before == null) return after - 1000;
  if (after == null) return before + 1000;
  return (before + after) / 2;
}
