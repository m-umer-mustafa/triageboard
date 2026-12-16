import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Activity, Board, Issue, User } from "./models.js";
import { LABELS, PRIORITIES, suggestSubtasks } from "./lib/triage.js";
import { issueText, search, triage } from "./ai/triage-ai.js";
import { embedOne } from "./ai/embeddings.js";
import { claudeSubtasks } from "./ai/claude.js";
import { addKeyRoutes, claudeAvailable, serverHasKey, userKey } from "./ai/userKey.js";
import { USERNAME, hashKey, newInviteCode, newKey, requireMember, requireUser, userFromKey } from "./auth.js";
import { COLUMNS, createDemo } from "./seed.js";

/**
 * REST API. People sign up with a name and a unique username (no email, no password); their
 * browser keeps a sign-in key. Projects are private to their members, joined with an invite
 * code from the owner. Every mutation is broadcast to the project's Socket.IO room.
 */
export function createRouter(io) {
  const router = express.Router();
  const room = (boardId) => `board:${boardId}`;
  const clean = (issue) => {
    const o = issue.toObject ? issue.toObject() : { ...issue };
    delete o.embedding;
    return o;
  };
  const publicUser = (u) => ({ _id: u._id, username: u.username, name: u.name });
  async function log(boardId, actor, text) {
    const a = await Activity.create({ board: boardId, actor, text });
    io.to(room(boardId)).emit("activity", a);
  }

  for (const name of ["boardId", "id", "userId"]) {
    router.param(name, (_req, res, next, v) => (mongoose.isValidObjectId(v) ? next() : res.status(404).json({ error: "Not found." })));
  }

  router.use(userKey);
  addKeyRoutes(router);

  router.get("/meta", (req, res) => res.json({ labels: Object.fromEntries(Object.entries(LABELS).map(([k, v]) => [k, v.color])), priorities: PRIORITIES, claude: claudeAvailable(req.anthropicKey), serverKey: serverHasKey }));

  /* ---------- people ---------- */

  const signUp = z.object({
    name: z.string().trim().min(1, "Type your name.").max(30),
    username: z.string().trim().toLowerCase().regex(USERNAME, "Usernames are 3 to 20 letters, numbers or underscores."),
  });

  router.get("/users/available", async (req, res) => {
    const u = String(req.query.username ?? "").trim().toLowerCase();
    if (!USERNAME.test(u)) return res.json({ available: false, reason: "3 to 20 letters, numbers or underscores." });
    res.json({ available: !(await User.exists({ username: u })) });
  });

  router.post("/users", async (req, res) => {
    const parsed = signUp.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Pick a name and a username." });
    if (await User.exists({ username: parsed.data.username })) return res.status(409).json({ error: "That username is taken." });
    const key = newKey();
    let user;
    try {
      user = await User.create({ ...parsed.data, keyHash: hashKey(key) });
    } catch (e) {
      if (e?.code === 11000) return res.status(409).json({ error: "That username is taken." });
      throw e;
    }
    const demo = await createDemo(user);
    res.status(201).json({ user: publicUser(user), key, demo: demo?._id ?? null });
  });

  // Sign in on another browser by pasting the sign-in key.
  router.post("/session", async (req, res) => {
    const user = await userFromKey(req.body?.key);
    if (!user) return res.status(401).json({ error: "That sign-in key does not match anyone." });
    res.json({ user: publicUser(user) });
  });

  // Everything below needs a signed-in user.
  router.use(requireUser);

  router.get("/me", (req, res) => res.json({ user: publicUser(req.user) }));

  /* ---------- projects ---------- */

  router.get("/boards", async (req, res) => {
    const boards = await Board.find({ members: req.user._id, template: false }).sort({ demo: -1, createdAt: 1 }).populate("owner", "name username").lean();
    const counts = await Issue.aggregate([
      { $match: { board: { $in: boards.map((b) => b._id) } } },
      { $group: { _id: "$board", total: { $sum: 1 }, open: { $sum: { $cond: [{ $ne: ["$column", "done"] }, 1, 0] } } } },
    ]);
    const by = new Map(counts.map((c) => [String(c._id), c]));
    res.json(
      boards.map(({ inviteCode: _i, members, ...b }) => ({
        ...b,
        role: String(b.owner?._id) === String(req.user._id) ? "owner" : "member",
        memberCount: members.length,
        issues: by.get(String(b._id))?.total ?? 0,
        open: by.get(String(b._id))?.open ?? 0,
      })),
    );
  });

  const projectInput = z.object({
    name: z.string().trim().min(1, "Give the project a name.").max(60),
    key: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,4}$/, "The key is 2 to 5 letters or digits, starting with a letter.").optional(),
  });
  const keyFrom = (name) => {
    const words = (name.match(/[A-Za-z][A-Za-z0-9]*/g) ?? []);
    const k = words.length > 1 ? words.map((w) => w[0]).join("") : (words[0] ?? "PRJ").slice(0, 3);
    return k.toUpperCase().slice(0, 4).padEnd(2, "X");
  };

  router.post("/boards", async (req, res) => {
    const parsed = projectInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Give the project a name." });
    const board = await Board.create({
      name: parsed.data.name,
      key: parsed.data.key ?? keyFrom(parsed.data.name),
      columns: COLUMNS,
      owner: req.user._id,
      members: [req.user._id],
      inviteCode: newInviteCode(),
    });
    await Activity.create({ board: board._id, actor: req.user.name, text: "created the project" });
    res.status(201).json(board);
  });

  router.post("/boards/join", async (req, res) => {
    const code = String(req.body?.code ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 8) return res.status(400).json({ error: "Invite codes are 8 characters." });
    const board = await Board.findOne({ inviteCode: code, template: false, demo: { $ne: true } });
    if (!board) return res.status(404).json({ error: "No project has that invite code. Ask the owner for a fresh one." });
    if (!board.members.some((m) => String(m) === String(req.user._id))) {
      board.members.push(req.user._id);
      await board.save();
      io.to(room(board._id)).emit("members:changed");
      await log(board._id, req.user.name, "joined the project");
    }
    res.json({ _id: board._id, name: board.name });
  });

  router.get("/boards/:boardId", requireMember, async (req, res) => {
    const board = await Board.findById(req.board._id).populate("members", "name username").lean();
    const [issues, activity] = await Promise.all([
      Issue.find({ board: board._id }).sort({ rank: 1 }).lean(),
      Activity.find({ board: board._id }).sort({ at: -1 }).limit(25).lean(),
    ]);
    if (!req.isOwner || board.demo) delete board.inviteCode;
    res.json({ board: { ...board, role: req.isOwner ? "owner" : "member" }, issues, activity });
  });

  router.patch("/boards/:boardId", requireMember, async (req, res) => {
    if (!req.isOwner) return res.status(403).json({ error: "Only the project owner can rename it." });
    const parsed = projectInput.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid change." });
    Object.assign(req.board, parsed.data);
    await req.board.save();
    io.to(room(req.board._id)).emit("members:changed");
    res.json({ _id: req.board._id, name: req.board.name, key: req.board.key });
  });

  router.post("/boards/:boardId/invite-code", requireMember, async (req, res) => {
    if (!req.isOwner) return res.status(403).json({ error: "Only the project owner can change the invite code." });
    if (req.board.demo) return res.status(400).json({ error: "The demo is private to you. Create a project to invite people." });
    req.board.inviteCode = newInviteCode();
    await req.board.save();
    res.json({ inviteCode: req.board.inviteCode });
  });

  // The owner removes someone, or a member leaves (removes themselves).
  router.delete("/boards/:boardId/members/:userId", requireMember, async (req, res) => {
    const target = req.params.userId;
    const self = target === String(req.user._id);
    if (!self && !req.isOwner) return res.status(403).json({ error: "Only the project owner can remove people." });
    if (target === String(req.board.owner)) return res.status(400).json({ error: "The owner cannot leave. Delete the project instead." });
    const removed = await User.findById(target).lean();
    req.board.members = req.board.members.filter((m) => String(m) !== target);
    await req.board.save();
    io.to(room(req.board._id)).emit("members:changed", { removed: target });
    if (removed) await log(req.board._id, req.user.name, self ? "left the project" : `removed ${removed.name}`);
    res.status(204).end();
  });

  router.delete("/boards/:boardId", requireMember, async (req, res) => {
    if (!req.isOwner) return res.status(403).json({ error: "Only the project owner can delete it." });
    const id = req.board._id;
    await Promise.all([Board.deleteOne({ _id: id }), Issue.deleteMany({ board: id }), Activity.deleteMany({ board: id })]);
    io.to(room(id)).emit("board:deleted");
    res.status(204).end();
  });

  /* ---------- issues ---------- */

  const draftInput = z.object({ title: z.string().trim().min(3).max(160), description: z.string().max(5000).default("") });

  // Live triage while the issue is being typed. Nothing is saved.
  router.post("/boards/:boardId/triage", requireMember, async (req, res) => {
    const parsed = draftInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Type a title first." });
    const existing = await Issue.find({ board: req.board._id }).select("+embedding number title column").lean();
    const { vector: _v, ...result } = await triage(parsed.data, existing);
    res.json(result);
  });

  const createInput = draftInput.extend({
    column: z.string().max(40).optional(),
    labels: z.array(z.enum(Object.keys(LABELS))).max(4).optional(),
    priority: z.enum(PRIORITIES).optional(),
    assignee: z.string().max(30).nullable().optional(),
  });

  router.post("/boards/:boardId/issues", requireMember, async (req, res) => {
    const parsed = createInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "An issue needs a title." });
    const board = await Board.findByIdAndUpdate(req.board._id, { $inc: { counter: 1 } }, { returnDocument: "after" });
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
      reporter: req.user.name,
      author: req.user._id,
      ai: { labels: t.labels.map((l) => l.label), priority: t.priority, reason: t.reason },
      embedding: t.vector,
    });
    io.to(room(board._id)).emit("issue:upsert", clean(issue));
    await log(board._id, req.user.name, `created ${board.key}-${issue.number} "${issue.title}"`);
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
  // Anyone on the project may move a card (column and order). Everything else is the author's or the owner's.
  const MOVE_ONLY = new Set(["column", "rank"]);

  /** The issue, its board, and whether the signed-in user may edit it. Null when not a member. */
  async function issueAccess(req) {
    const issue = await Issue.findById(req.params.id);
    if (!issue) return null;
    const board = await Board.findOne({ _id: issue.board, members: req.user._id, template: false });
    if (!board) return null;
    const owner = String(board.owner) === String(req.user._id);
    const author = Boolean(issue.author) && String(issue.author) === String(req.user._id);
    return { issue, board, canEdit: owner || author };
  }

  router.patch("/issues/:id", async (req, res) => {
    const parsed = patchInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid change." });
    const access = await issueAccess(req);
    if (!access) return res.status(404).json({ error: "Issue not found." });
    const { issue, board, canEdit } = access;
    if (!canEdit && Object.keys(parsed.data).some((k) => !MOVE_ONLY.has(k))) {
      return res.status(403).json({ error: `Only ${issue.reporter ?? "the author"} or the project owner can edit this issue.` });
    }
    if (parsed.data.column && !board.columns.some((c) => c.id === parsed.data.column)) return res.status(400).json({ error: "Unknown column." });
    const before = { column: issue.column, priority: issue.priority, assignee: issue.assignee };
    Object.assign(issue, parsed.data);
    if (parsed.data.title || parsed.data.description != null) issue.embedding = await embedOne(issueText(issue.title, issue.description));
    await issue.save();
    io.to(room(issue.board)).emit("issue:upsert", clean(issue));

    const ref = `${board.key}-${issue.number}`;
    const colName = (id) => board.columns.find((c) => c.id === id)?.name ?? id;
    const actor = req.user.name;
    if (parsed.data.column && parsed.data.column !== before.column) await log(issue.board, actor, `moved ${ref} to ${colName(issue.column)}`);
    else if (parsed.data.priority && parsed.data.priority !== before.priority) await log(issue.board, actor, `set ${ref} to ${issue.priority} priority`);
    else if (parsed.data.assignee !== undefined && parsed.data.assignee !== before.assignee) await log(issue.board, actor, issue.assignee ? `assigned ${ref} to ${issue.assignee}` : `unassigned ${ref}`);
    res.json(clean(issue));
  });

  router.delete("/issues/:id", async (req, res) => {
    const access = await issueAccess(req);
    if (!access) return res.status(404).json({ error: "Issue not found." });
    if (!access.canEdit) return res.status(403).json({ error: `Only ${access.issue.reporter ?? "the author"} or the project owner can delete this issue.` });
    await access.issue.deleteOne();
    io.to(room(access.board._id)).emit("issue:delete", String(access.issue._id));
    await log(access.board._id, req.user.name, `deleted ${access.board.key}-${access.issue.number}`);
    res.status(204).end();
  });

  router.post("/issues/:id/subtasks/suggest", async (req, res) => {
    const access = await issueAccess(req);
    if (!access) return res.status(404).json({ error: "Issue not found." });
    const { issue } = access;
    const fromClaude = await claudeSubtasks(issue.title, issue.description, req.anthropicKey);
    res.json({ subtasks: fromClaude ?? suggestSubtasks(issue.title, issue.description, issue.labels), source: fromClaude ? "claude" : "rules" });
  });

  router.get("/boards/:boardId/search", requireMember, async (req, res) => {
    const q = z.string().trim().min(2).max(200).safeParse(req.query.q);
    if (!q.success) return res.json([]);
    const issues = await Issue.find({ board: req.board._id }).select("+embedding").lean();
    const hits = await search(q.data, issues);
    res.json(hits.map(({ issue, score }) => ({ ...clean(issue), score: Math.round(score * 100) / 100 })));
  });

  return router;
}
