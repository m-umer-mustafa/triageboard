import mongoose from "mongoose";

const boardSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    key: { type: String, required: true, uppercase: true, maxlength: 5 },
    columns: [{ _id: false, id: String, name: String }],
    counter: { type: Number, default: 0 },
  },
  { timestamps: true },
);

const issueSchema = new mongoose.Schema(
  {
    board: { type: mongoose.Schema.Types.ObjectId, ref: "Board", required: true, index: true },
    number: { type: Number, required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: "", maxlength: 5000 },
    column: { type: String, required: true },
    rank: { type: Number, required: true },
    labels: [String],
    priority: { type: String, enum: ["urgent", "high", "medium", "low"], default: "medium" },
    assignee: { type: String, default: null },
    reporter: String,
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
  board: { type: mongoose.Schema.Types.ObjectId, index: true },
  actor: String,
  text: String,
  at: { type: Date, default: Date.now },
});

export const Board = mongoose.model("Board", boardSchema);
export const Issue = mongoose.model("Issue", issueSchema);
export const Activity = mongoose.model("Activity", activitySchema);
