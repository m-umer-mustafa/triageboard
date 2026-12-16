import { Activity, Board, Issue } from "./models.js";

/**
 * Removes boards left from before accounts existed: they have no owner, so nobody can open them.
 * The hidden template has no owner either and is kept. Safe to run on every start.
 */
export async function removeOwnerlessBoards() {
  const boards = await Board.find({ owner: null, template: { $ne: true } }).select("_id").lean();
  if (!boards.length) return;
  const ids = boards.map((b) => b._id);
  const [issues, activity] = await Promise.all([Issue.deleteMany({ board: { $in: ids } }), Activity.deleteMany({ board: { $in: ids } })]);
  await Board.deleteMany({ _id: { $in: ids } });
  console.log(`[cleanup] removed ${ids.length} ownerless boards, ${issues.deletedCount} issues, ${activity.deletedCount} activity rows`);
}
