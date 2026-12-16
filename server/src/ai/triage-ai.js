import { embed, embedOne } from "./embeddings.js";
import { LABELS, cosine, findDuplicates, labelsInQuery, pickLabels, priorityFor } from "../lib/triage.js";

let labelVectors = null;
const labelVecs = () => (labelVectors ??= embed(Object.values(LABELS).map((l) => l.prototype)));

export const issueText = (title, description = "") => `${title}. ${description}`.slice(0, 1200);

/** Full triage for a draft issue against the issues already on the board. */
export async function triage({ title, description = "" }, existing = []) {
  const text = issueText(title, description);
  const [vector, protos] = await Promise.all([embedOne(text), labelVecs()]);
  const labels = pickLabels(protos.map((p) => cosine(vector, p)), text);
  const { priority, reason } = priorityFor(text, labels.map((l) => l.label));
  return { vector, labels, priority, reason, duplicates: findDuplicates(vector, existing) };
}

/** Semantic search: meaning first, with a boost for literal title matches. */
export async function search(query, issues) {
  const v = await embedOne(query);
  const q = query.toLowerCase();
  const wantedLabels = labelsInQuery(q);
  return issues
    .filter((i) => i.embedding?.length)
    .map((i) => ({
      issue: i,
      score:
        cosine(v, i.embedding) +
        (i.title.toLowerCase().includes(q) ? 0.25 : 0) +
        (wantedLabels.some((l) => i.labels?.includes(l)) ? 0.2 : 0) +
        (/^\D*\d+$/.test(q) && String(i.number) === q.replace(/\D/g, "") ? 1 : 0),
    }))
    .filter((r) => r.score > 0.22)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}
