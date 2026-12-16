import { Activity, Board, Issue } from "./models.js";

// Sample teammates for the demo project. A demo belongs to one person, so these three keep it
// feeling like a shared board: they show up as online, open cards, and now and then move one.
// They only ever act on demo boards, and only while their owner has the demo open.
export const DEMO_TEAM = [
  { id: "demo:ayesha", name: "Ayesha", username: "ayesha (sample)", color: "#ff5c7a" },
  { id: "demo:hamza", name: "Hamza", username: "hamza (sample)", color: "#4dd4ac" },
  { id: "demo:sara", name: "Sara", username: "sara (sample)", color: "#c77dff" },
];

const NEXT = { backlog: "todo", todo: "doing", doing: "review", review: "done" };
const MAX_MOVES = 6; // per visit, so the sample backlog is not emptied into Done
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (lo, hi) => lo + Math.random() * (hi - lo);

/**
 * Runs the sample team on one demo board while someone is in its room.
 * `presence` is the board's live member map; `broadcast` re-sends presence to the room.
 */
export function startDemoTeam(io, boardId, presence, broadcast) {
  const room = `board:${boardId}`;
  let moves = 0;
  let timer = null;
  let stopped = false;
  for (const m of DEMO_TEAM) presence.set(m.id, { ...m, userId: m.id, focus: null, sample: true });
  broadcast();

  async function step() {
    if (stopped) return;
    try {
      const board = await Board.findOne({ _id: boardId, demo: true }).lean();
      if (!board) return stop();
      const mate = pick(DEMO_TEAM);
      const member = presence.get(mate.id);
      const open = await Issue.find({ board: boardId, column: { $ne: "done" } }).select("_id number column").lean();
      if (!open.length || !member) return schedule();
      const issue = pick(open);

      // Look at a card first (a coloured ring on everyone's screen), then sometimes move it.
      member.focus = String(issue._id);
      broadcast();
      await new Promise((r) => setTimeout(r, between(2500, 4500)));
      if (stopped) return;
      member.focus = null;
      broadcast();

      if (moves < MAX_MOVES && Math.random() < 0.6 && NEXT[issue.column]) {
        const to = NEXT[issue.column];
        const top = await Issue.findOne({ board: boardId, column: to }).sort({ rank: 1 }).select("rank").lean();
        const moved = await Issue.findByIdAndUpdate(issue._id, { column: to, rank: (top?.rank ?? 1000) - 1000 }, { returnDocument: "after" }).lean();
        if (moved) {
          moves += 1;
          io.to(room).emit("issue:upsert", moved);
          const colName = board.columns.find((c) => c.id === to)?.name ?? to;
          const a = await Activity.create({ board: boardId, actor: mate.name, text: `moved ${board.key}-${moved.number} to ${colName}` });
          io.to(room).emit("activity", a);
        }
      }
    } catch (e) {
      console.error("[demo team]", e.message);
    }
    schedule();
  }
  function schedule() {
    if (!stopped) timer = setTimeout(step, between(9000, 16000));
  }
  function stop() {
    stopped = true;
    clearTimeout(timer);
    for (const m of DEMO_TEAM) presence.delete(m.id);
  }
  timer = setTimeout(step, 4000);
  return stop;
}
