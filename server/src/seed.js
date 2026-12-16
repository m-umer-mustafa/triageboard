// Seeds a demo board with a realistic backlog. Labels and priority are set by
// the same triage pipeline the app uses, so the demo shows real model output.
import { Activity, Board, Issue } from "./models.js";
import { triage } from "./ai/triage-ai.js";

const COLUMNS = [
  { id: "backlog", name: "Backlog" },
  { id: "todo", name: "Todo" },
  { id: "doing", name: "In progress" },
  { id: "review", name: "In review" },
  { id: "done", name: "Done" },
];

// [column, title, description, assignee]
const ISSUES = [
  ["doing", "Checkout fails with 500 when the cart has a discount code", "Payments are failing for everyone using a promo code since the last deploy. Stack trace points at the price rounding helper.", "Omer"],
  ["todo", "Password reset token is leaked in the server logs", "The reset link including the token is logged at info level in production.", "Ayesha"],
  ["backlog", "Add dark mode to the dashboard", "Users keep asking for a dark theme. Respect the OS setting by default.", null],
  ["todo", "Search page takes 6 seconds to load on large accounts", "Looks like an N+1 query when loading tags for each result.", "Hamza"],
  ["review", "Export transactions as CSV", "- Add an export button to the transactions page\n- Stream the CSV from the API\n- Include category and notes columns", "Omer"],
  ["backlog", "README setup steps are out of date", "The env var names changed and the seed command no longer exists.", null],
  ["done", "Move CI from Travis to GitHub Actions", "Run tests and build on every pull request, cache node_modules.", "Hamza"],
  ["backlog", "Settings button is misaligned on mobile", "On small screens the gear icon overlaps the avatar. Minor, cosmetic.", null],
  ["todo", "Allow users to invite teammates by email", "Owners should be able to invite people and choose their role.", "Ayesha"],
  ["doing", "Dashboard charts lag when scrolling", "Scrolling the overview page drops frames on mid-range laptops.", "Sara"],
  ["backlog", "Add rate limiting to the login endpoint", "We have no protection against password guessing right now.", null],
  ["done", "Dockerfile for production builds", "Multi-stage build, non-root user, health check.", "Hamza"],
  ["review", "Empty state for new users with no data", "Show a friendly illustration and a button to add the first item.", "Sara"],
  ["backlog", "Document the public REST API", "Write reference docs for every endpoint with request and response examples.", null],
];

export async function seedIfEmpty() {
  if (await Board.exists({})) return;
  const board = await Board.create({ name: "Spendlens v2", key: "SPL", columns: COLUMNS, counter: 0 });
  const existing = [];
  const ranks = {};
  for (const [column, title, description, assignee] of ISSUES) {
    const t = await triage({ title, description }, existing);
    ranks[column] = (ranks[column] ?? 0) + 1000;
    board.counter += 1;
    const issue = await Issue.create({
      board: board._id,
      number: board.counter,
      title,
      description,
      column,
      rank: ranks[column],
      labels: t.labels.map((l) => l.label),
      priority: t.priority,
      assignee,
      reporter: "Omer",
      ai: { labels: t.labels.map((l) => l.label), priority: t.priority, reason: t.reason },
      embedding: t.vector,
    });
    existing.push({ ...issue.toObject(), embedding: t.vector });
  }
  await board.save();
  await Activity.create({ board: board._id, actor: "Omer", text: "created the board" });
  console.log(`[seed] demo board with ${ISSUES.length} issues`);
}
