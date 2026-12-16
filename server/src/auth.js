import crypto from "node:crypto";
import { Board, User } from "./models.js";

export const USERNAME = /^[a-z0-9_]{3,20}$/;
export const newKey = () => `tbk_${crypto.randomBytes(24).toString("base64url")}`;
export const hashKey = (key) => crypto.createHash("sha256").update(String(key)).digest("hex");

// Invite codes skip look-alike characters (0/O, 1/I/L) so they are easy to read out.
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newInviteCode() {
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

export async function userFromKey(key) {
  if (typeof key !== "string" || key.length < 20 || key.length > 100) return null;
  return User.findOne({ keyHash: hashKey(key) }).lean();
}

/** Express: the signed-in user from "Authorization: Bearer <key>", or 401. */
export async function requireUser(req, res, next) {
  const key = (req.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const user = await userFromKey(key);
  if (!user) return res.status(401).json({ error: "Sign in to continue." });
  req.user = user;
  next();
}

/** Express: loads :boardId and makes sure the signed-in user is a member of it. */
export async function requireMember(req, res, next) {
  const board = await Board.findOne({ _id: req.params.boardId, members: req.user._id, template: false });
  if (!board) return res.status(404).json({ error: "Project not found." });
  req.board = board;
  req.isOwner = String(board.owner) === String(req.user._id);
  next();
}

export const isMember = (board, user) => board.members.some((m) => String(m._id ?? m) === String(user._id));
export const isOwner = (board, user) => String(board.owner) === String(user._id);
