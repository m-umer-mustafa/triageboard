import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api, type Board, type Issue, type Priority } from "../lib/api";
import { Avatar, LabelChip, PRIORITY_META, PriorityIcon } from "./bits";

const PEOPLE = ["Omer", "Ayesha", "Hamza", "Sara"];

type Props = { issue: Issue; board: Board; labelColors: Record<string, string>; onClose: () => void };

export default function IssueDrawer({ issue, board, labelColors, onClose }: Props) {
  const [title, setTitle] = useState(issue.title);
  const [description, setDescription] = useState(issue.description);
  const [suggesting, setSuggesting] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    setTitle(issue.title);
    setDescription(issue.description);
  }, [issue._id, issue.title, issue.description]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = (patch: Partial<Issue>) => api.update(issue._id, patch);
  const toggleLabel = (l: string) => save({ labels: issue.labels.includes(l) ? issue.labels.filter((x) => x !== l) : [...issue.labels, l] });

  async function suggest() {
    setSuggesting(true);
    const r = await api.subtasks(issue._id);
    setSource(r.source);
    await save({ subtasks: [...issue.subtasks, ...r.subtasks.filter((s) => !issue.subtasks.some((x) => x.text === s)).map((text) => ({ text, done: false }))] });
    setSuggesting(false);
  }

  return (
    <>
      <motion.div className="fixed inset-0 z-30 bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 38 }}
        className="glass fixed inset-y-0 right-0 z-40 flex w-[min(520px,100vw)] flex-col overflow-y-auto border-y-0 border-r-0 p-6"
      >
        <div className="mb-4 flex items-center justify-between font-mono text-xs text-dim">
          <span>
            {board.key}-{issue.number} · {board.columns.find((c) => c.id === issue.column)?.name}
          </span>
          <button onClick={onClose} className="rounded px-2 py-1 hover:bg-white/5" aria-label="Close">
            Esc
          </button>
        </div>
        <textarea
          value={title}
          rows={2}
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, ""))}
          onBlur={() => title !== issue.title && title.trim().length >= 3 && save({ title })}
          className="resize-none bg-transparent text-xl font-semibold leading-snug outline-none"
          aria-label="Title"
        />
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} onBlur={() => description !== issue.description && save({ description })} rows={5} placeholder="No description" className="mt-3 resize-none bg-transparent text-sm leading-6 text-fog/85 outline-none" />

        <div className="mt-5 grid grid-cols-[90px_1fr] items-center gap-y-3 text-sm">
          <span className="text-dim">Priority</span>
          <div className="flex gap-1">
            {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
              <button key={p} onClick={() => save({ priority: p })} className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs ${issue.priority === p ? "bg-raised text-fog ring-1 ring-edge" : "text-dim hover:text-fog"}`}>
                <PriorityIcon p={p} /> {PRIORITY_META[p].label}
              </button>
            ))}
          </div>
          <span className="text-dim">Assignee</span>
          <div className="flex gap-1.5">
            {PEOPLE.map((p) => (
              <button key={p} onClick={() => save({ assignee: issue.assignee === p ? null : p })} className={`rounded-full transition ${issue.assignee === p ? "scale-110 ring-2 ring-volt" : "opacity-50 hover:opacity-100"}`}>
                <Avatar name={p} size={26} />
              </button>
            ))}
          </div>
          <span className="text-dim">Labels</span>
          <div className="flex flex-wrap gap-1.5">
            {Object.keys(labelColors).map((l) => (
              <button key={l} onClick={() => toggleLabel(l)} className={issue.labels.includes(l) ? "" : "opacity-40 hover:opacity-80"}>
                <LabelChip name={l} color={labelColors[l]} ghost={!issue.labels.includes(l)} />
              </button>
            ))}
          </div>
        </div>
        {issue.ai?.reason && (
          <p className="mt-4 rounded-lg border border-edge bg-panel px-3 py-2 text-xs text-dim">
            AI triage suggested <b className="text-fog">{issue.ai.labels.join(", ")}</b> and <b className="text-fog">{issue.ai.priority}</b> priority: {issue.ai.reason}.
          </p>
        )}

        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold">Subtasks</p>
            <button onClick={suggest} disabled={suggesting} className="rounded-lg border border-volt/40 bg-volt/10 px-2.5 py-1 text-xs font-medium text-volt transition hover:bg-volt/20 disabled:opacity-50">
              {suggesting ? "Thinking..." : "Suggest subtasks"}
            </button>
          </div>
          <ul className="space-y-1">
            <AnimatePresence initial={false}>
              {issue.subtasks.map((s, i) => (
                <motion.li key={s.text} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} exit={{ opacity: 0 }} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-white/5">
                  <button
                    onClick={() => save({ subtasks: issue.subtasks.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })}
                    className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${s.done ? "border-mint bg-mint" : "border-dim"}`}
                    aria-label={s.done ? "Mark not done" : "Mark done"}
                  >
                    {s.done && (
                      <svg viewBox="0 0 12 12" className="h-3 w-3">
                        <motion.path d="M2.5 6.5l2.2 2.2 4.8-5" fill="none" stroke="#0b0d14" strokeWidth="2" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} />
                      </svg>
                    )}
                  </button>
                  <span className={s.done ? "text-dim line-through" : ""}>{s.text}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          {source && <p className="mt-2 font-mono text-[10px] text-dim">from {source === "claude" ? "Claude" : "the description or a checklist for this label"}</p>}
        </div>

        <button
          onClick={async () => {
            await api.remove(issue._id);
            onClose();
          }}
          className="mt-auto self-start pt-8 text-xs text-rose/80 hover:text-rose"
        >
          Delete issue
        </button>
      </motion.aside>
    </>
  );
}
