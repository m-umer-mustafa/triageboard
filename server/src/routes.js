import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Activity, Board, Issue } from "./models.js";
import { LABELS, PRIORITIES, suggestSubtasks } from "./lib/triage.js";
import { issueText, search, triage } from "./ai/triage-ai.js";
import { embedOne } from "./ai/embeddings.js";
import { claudeSubtasks } from "./ai/claude.js";
import { addKeyRoutes, claudeAvailable, serverHasKey, userKey } from "./ai/userKey.js";

/** REST API. Every mutation is broadcast to everyone viewing the board via Socket.IO. */
export function createRouter(io) {
  const router = express.Router();
  const room = (boardId) => `board:${boardId}`;
  const actorOf = (req) => String(req.get("x-actor") || "Someone").slice(0, 30);
  const clean = (issue) => {
    const o = issue.toObject ? issue.toObject() : { ...issue };
    delete o.embedding;
    return o;
  };
  async function log(boardId, actor, text) {
    const a = await Activity.create({ board: boardId, actor, text });
    io.to(room(boardId)).emit("activity", a);
  }

  for (const name of ["boardId", "id"]) {
    router.param(name, (_req, res, next, v) => (mongoose.isValidObjectId(v) ? next() : res.status(404).json({ error: "Not found." })));
  }

  router.use(userKey);
  addKeyRoutes(router);

  router.get("/meta", (req, res) => res.json({ labels: Object.fromEntries(Object.entries(LABELS).map(([k, v]) => [k, v.color])), priorities: PRIORITIES, claude: claudeAvailable(req.anthropicKey), serverKey: serverHasKey }));

  router.get("/boards", async (_req, res) => res.json(await Board.find().sort({ createdAt: 1 }).lean()));

  router.get("/boards/:boardId", async (req, res) => {
    const board = await Board.findById(req.params.boardId).lean();
    if (!board) return res.status(404).json({ error: "Board not found." });
    const [issues, activity] = await Promise.all([
      Issue.find({ board: board._id }).sort({ rank: 1 }).lean(),
      Activity.find({ board: board._id }).sort({ at: -1 }).limit(25).lean(),
    ]);
    res.json({ board, issues, activity });
  });

  const draftInput = z.object({ title: z.string().trim().min(3).max(160), description: z.string().max(5000).default("") });

  // Live triage while the issue is being typed. Nothing is saved.
  router.post("/boards/:boardId/triage", async (req, res) => {
    const parsed = draftInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Type a title first." });
    const existing = await Issue.find({ board: req.params.boardId }).select("+embedding number title column").lean();
    const { vector: _v, ...result } = await triage(parsed.data, existing);
    res.json(result);
  });

  const createInput = draftInput.extend({
    column: z.string().max(40).optional(),
    labels: z.array(z.enum(Object.keys(LABELS))).max(4).optional(),
    priority: z.enum(PRIORITIES).optional(),
    assignee: z.string().max(30).nullable().optional(),
  });

  router.post("/boards/:boardId/issues", async (req, res) => {
    const parsed = createInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "An issue needs a title." });
    const board = await Board.findByIdAndUpdate(req.params.boardId, { $inc: { counter: 1 } }, { new: true });
    if (!board) return res.status(404).json({ error: "Board not found." });
    const data = parsed.data;
    const existing = await Issue.find({ board: board._id }).select("+embedding number title column").lean();
    const t = await triage(data, existing);
    const column = board.columns.some((c) => c.id === data.column) ? data.column : board.columns[0].id;
    const first = await Issue.findOne({ board: board._id, column }).sort({ rank: 1 }).lean();
    const issue = await Issue.create({
      board: board._id,
      number: board.counter,
      title: data.title,
      description: data.description,
      column,
      rank: first ? first.rank - 1000 : 1000,
      labels: data.labels ?? t.labels.map((l) => l.label),
      priority: data.priority ?? t.priority,
      assignee: data.assignee ?? null,
      reporter: actorOf(req),
      ai: { labels: t.labels.map((l) => l.label), priority: t.priority, reason: t.reason },
      embedding: t.vector,
    });
    io.to(room(board._id)).emit("issue:upsert", clean(issue));
    await log(board._id, actorOf(req), `created ${board.key}-${issue.number} "${issue.title}"`);
    res.status(201).json(clean(issue));
  });

  const patchInput = z.object({
    title: z.string().trim().min(3).max(160),
    description: z.string().max(5000),
    column: z.string().max(40),
    rank: z.number(),
    labels: z.array(z.enum(Object.keys(LABELS))).max(4),
    priority: z.enum(PRIORITIES),
    assignee: z.string().max(30).nullable(),
    subtasks: z.array(z.object({ text: z.string().max(200), done: z.boolean() })).max(20),
  }).partial();

  router.patch("/issues/:id", async (req, res) => {
    const parsed = patchInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid change." });
    const issue = await Issue.findById(req.params.id);
    if (!issue) return res.status(404).json({ error: "Issue not found." });
    const board = await Board.findById(issue.board).lean();
    const before = { column: issue.column, priority: issue.priority, assignee: issue.assignee };
    Object.assign(issue, parsed.data);
    if (parsed.data.title || parsed.data.description != null) issue.embedding = await embedOne(issueText(issue.title, issue.description));
    await issue.save();
    io.to(room(issue.board)).emit("issue:upsert", clean(issue));

    const ref = `${board.key}-${issue.number}`;
    const colName = (id) => board.columns.find((c) => c.id === id)?.name ?? id;
    if (parsed.data.column && parsed.data.column !== before.column) await log(issue.board, actorOf(req), `moved ${ref} to ${colName(issue.column)}`);
    else if (parsed.data.priority && parsed.data.priority !== before.priority) await log(issue.board, actorOf(req), `set ${ref} to ${issue.priority} priority`);
    else if (parsed.data.assignee !== undefined && parsed.data.assignee !== before.assignee) await log(issue.board, actorOf(req), issue.assignee ? `assigned ${ref} to ${issue.assignee}` : `unassigned ${ref}`);
    res.json(clean(issue));
  });

  router.delete("/issues/:id", async (req, res) => {
    const issue = await Issue.findByIdAndDelete(req.params.id);
    if (issue) {
      const board = await Board.findById(issue.board).lean();
      io.to(room(issue.board)).emit("issue:delete", String(issue._id));
      await log(issue.board, actorOf(req), `deleted ${board.key}-${issue.number}`);
    }
    res.status(204).end();
  });

  router.post("/issues/:id/subtasks/suggest", async (req, res) => {
    const issue = await Issue.findById(req.params.id).lean();
    if (!issue) return res.status(404).json({ error: "Issue not found." });
    const fromClaude = await claudeSubtasks(issue.title, issue.description, req.anthropicKey);
    res.json({ subtasks: fromClaude ?? suggestSubtasks(issue.title, issue.description, issue.labels), source: fromClaude ? "claude" : "rules" });
  });

  router.get("/boards/:boardId/search", async (req, res) => {
    const q = z.string().trim().min(2).max(200).safeParse(req.query.q);
    if (!q.success) return res.json([]);
    const issues = await Issue.find({ board: req.params.boardId }).select("+embedding").lean();
    const hits = await search(q.data, issues);
    res.json(hits.map(({ issue, score }) => ({ ...clean(issue), score: Math.round(score * 100) / 100 })));
  });

  return router;
}
