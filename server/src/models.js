import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// No email or password: a person picks a display name and a unique username, and the browser
// keeps a random sign-in key. Only a SHA-256 hash of that key is stored.
const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 20 },
    name: { type: String, required: true, trim: true, maxlength: 30 },
    keyHash: { type: String, required: true, unique: true, select: false },
  },
  { timestamps: true },
);

const boardSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, maxlength: 60 },
    key: { type: String, required: true, uppercase: true, maxlength: 5 },
    columns: [{ _id: false, id: String, name: String }],
    counter: { type: Number, default: 0 },
    owner: { type: ObjectId, ref: "User", index: true },
    members: [{ type: ObjectId, ref: "User", index: true }],
    // Share this with someone to let them join. Only the owner sees it.
    inviteCode: { type: String, unique: true, sparse: true },
    // The sample backlog every new user gets a private copy of. Never shown to anyone.
    template: { type: Boolean, default: false },
    demo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

const issueSchema = new mongoose.Schema(
  {
    board: { type: ObjectId, ref: "Board", required: true, index: true },
    number: { type: Number, required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: "", maxlength: 5000 },
    column: { type: String, required: true },
    rank: { type: Number, required: true },
    labels: [String],
    priority: { type: String, enum: ["urgent", "high", "medium", "low"], default: "medium" },
    // A member's username, or a sample person's name on demo boards.
    assignee: { type: String, default: null },
    reporter: String,
    // Who created it. Only they (and the project owner) can edit or delete it.
    author: { type: ObjectId, ref: "User", default: null },
    ai: { labels: [String], priority: String, reason: String },
    subtasks: [{ _id: false, text: String, done: { type: Boolean, default: false } }],
    // 384-d sentence embedding of title + description, used for duplicates and search.
    embedding: { type: [Number], select: false },
  },
  { timestamps: true },
);
issueSchema.index({ board: 1, column: 1, rank: 1 });
issueSchema.index({ board: 1, number: 1 }, { unique: true });

const activitySchema = new mongoose.Schema({
  board: { type: ObjectId, index: true },
  actor: String,
  text: String,
  at: { type: Date, default: Date.now },
});

export const User = mongoose.model("User", userSchema);
export const Board = mongoose.model("Board", boardSchema);
export const Issue = mongoose.model("Issue", issueSchema);
export const Activity = mongoose.model("Activity", activitySchema);
