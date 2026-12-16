import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api, canEdit, type Board, type Issue, type Priority } from "../lib/api";
import { Avatar, LabelChip, PRIORITY_META, PriorityIcon } from "./bits";

export type Person = { id: string; name: string };
type Props = { issue: Issue; board: Board; labelColors: Record<string, string>; people: Person[]; nameOf: (a: string) => string; onClose: () => void };

export default function IssueDrawer({ issue, board, labelColors, people, nameOf, onClose }: Props) {
  const editable = canEdit(issue, board);
  const [title, setTitle] = useState(issue.title);
  const [description, setDescription] = useState(issue.description);
  const [suggesting, setSuggesting] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setTitle(issue.title);
    setDescription(issue.description);
  }, [issue._id, issue.title, issue.description]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = async (patch: Partial<Issue>) => {
    setError("");
    try {
      await api.update(issue._id, patch);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const toggleLabel = (l: string) => save({ labels: issue.labels.includes(l) ? issue.labels.filter((x) => x !== l) : [...issue.labels, l] });

  async function suggest() {
    setSuggesting(true);
    try {
      const r = await api.subtasks(issue._id);
      setSource(r.source);
      await save({ subtasks: [...issue.subtasks, ...r.subtasks.filter((s) => !issue.subtasks.some((x) => x.text === s)).map((text) => ({ text, done: false }))] });
    } finally {
      setSuggesting(false);
    }
  }

  // Moving between columns is open to everyone on the project. The card goes to the top of its new column.
  const move = (column: string) => column !== issue.column && save({ column, rank: -Date.now() / 1000 });

  return (
    <>
      <motion.div className="fixed inset-0 z-30 bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside
        role="dialog"
        aria-label={`${board.key}-${issue.number}`}
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 38 }}
        className="glass fixed inset-y-0 right-0 z-40 flex w-[min(520px,100vw)] flex-col overflow-y-auto border-y-0 border-r-0 p-5 sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-3 font-mono text-xs text-dim">
          <span className="min-w-0 truncate">
            {board.key}-{issue.number} · filed by {issue.reporter ?? "someone"}
          </span>
          <button onClick={onClose} className="rounded px-2 py-1 hover:bg-white/5" aria-label="Close">
            Esc
          </button>
        </div>

        {!editable && (
          <p className="mb-4 rounded-lg border border-edge bg-panel px-3 py-2 text-xs text-dim">
            Only {issue.reporter ?? "the person who filed this"} or the project owner can edit this issue. You can still move it.
          </p>
        )}

        {editable ? (
          <>
            <textarea
              value={title}
              rows={2}
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, ""))}
              onBlur={() => title !== issue.title && title.trim().length >= 3 && save({ title })}
              className="resize-none bg-transparent text-xl font-semibold leading-snug outline-none"
              aria-label="Title"
            />
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} onBlur={() => description !== issue.description && save({ description })} rows={5} placeholder="No description" className="mt-3 resize-none bg-transparent text-base leading-6 text-fog/85 outline-none sm:text-sm" aria-label="Description" />
          </>
        ) : (
          <>
            <h2 className="break-words text-xl font-semibold leading-snug">{issue.title}</h2>
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-fog/85">{issue.description || <span className="text-dim">No description</span>}</p>
          </>
        )}

        <div className="mt-5 grid grid-cols-[80px_minmax(0,1fr)] items-center gap-y-3 text-sm sm:grid-cols-[90px_minmax(0,1fr)]">
          <span className="text-dim">Status</span>
          <div className="flex flex-wrap gap-1">
            {board.columns.map((c) => (
              <button key={c.id} onClick={() => move(c.id)} className={`rounded-md px-2 py-1 text-xs ${issue.column === c.id ? "bg-raised text-fog ring-1 ring-edge" : "text-dim hover:text-fog"}`}>
                {c.name}
              </button>
            ))}
          </div>
          <span className="text-dim">Priority</span>
          <div className="flex flex-wrap gap-1">
            {(Object.keys(PRIORITY_META) as Priority[])
              .filter((p) => editable || issue.priority === p)
              .map((p) => (
                <button key={p} disabled={!editable} onClick={() => save({ priority: p })} className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs disabled:cursor-default ${issue.priority === p ? "bg-raised text-fog ring-1 ring-edge" : "text-dim hover:text-fog"}`}>
                  <PriorityIcon p={p} /> {PRIORITY_META[p].label}
                </button>
              ))}
          </div>
          <span className="text-dim">Assignee</span>
          {editable ? (
            <div className="min-w-0">
              <div className="flex flex-wrap gap-1.5">
                {people.map((p) => (
                  <button key={p.id} title={p.name} aria-label={`Assign to ${p.name}`} onClick={() => save({ assignee: issue.assignee === p.id ? null : p.id })} className={`rounded-full transition ${issue.assignee === p.id ? "scale-110 ring-2 ring-volt" : "opacity-50 hover:opacity-100"}`}>
                    <Avatar name={p.name} size={26} />
                  </button>
                ))}
              </div>
              {issue.assignee && <p className="mt-1 truncate text-xs text-dim">{nameOf(issue.assignee)}</p>}
            </div>
          ) : issue.assignee ? (
            <span className="flex min-w-0 items-center gap-2">
              <Avatar name={nameOf(issue.assignee)} size={22} /> <span className="truncate">{nameOf(issue.assignee)}</span>
            </span>
          ) : (
            <span className="text-dim">Nobody</span>
          )}
          <span className="text-dim">Labels</span>
          <div className="flex flex-wrap gap-1.5">
            {Object.keys(labelColors)
              .filter((l) => editable || issue.labels.includes(l))
              .map((l) => (
                <button key={l} disabled={!editable} onClick={() => toggleLabel(l)} className={issue.labels.includes(l) ? "" : "opacity-40 hover:opacity-80"}>
                  <LabelChip name={l} color={labelColors[l]} ghost={!issue.labels.includes(l)} />
                </button>
              ))}
            {!editable && issue.labels.length === 0 && <span className="text-dim">None</span>}
          </div>
        </div>
        {issue.ai?.reason && (
          <p className="mt-4 rounded-lg border border-edge bg-panel px-3 py-2 text-xs text-dim">
            AI triage suggested <b className="text-fog">{issue.ai.labels.join(", ")}</b> and <b className="text-fog">{issue.ai.priority}</b> priority: {issue.ai.reason}.
          </p>
        )}

        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">Subtasks</p>
            {editable && (
              <button onClick={suggest} disabled={suggesting} className="rounded-lg border border-volt/40 bg-volt/10 px-2.5 py-1 text-xs font-medium text-volt transition hover:bg-volt/20 disabled:opacity-50">
                {suggesting ? "Thinking..." : "Suggest subtasks"}
              </button>
            )}
          </div>
          {issue.subtasks.length === 0 && <p className="text-xs text-dim">None yet.</p>}
          <ul className="space-y-1">
            <AnimatePresence initial={false}>
              {issue.subtasks.map((s, i) => (
                <motion.li key={s.text} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} exit={{ opacity: 0 }} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-white/5">
                  <button
                    disabled={!editable}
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
                  <span className={`min-w-0 break-words ${s.done ? "text-dim line-through" : ""}`}>{s.text}</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          {source && <p className="mt-2 font-mono text-[10px] text-dim">from {source === "claude" ? "Claude" : "the description or a checklist for this label"}</p>}
        </div>

        {error && <p className="mt-4 text-sm text-rose">{error}</p>}

        {editable && (
          <div className="mt-auto pt-8">
            {confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span>Delete this issue for everyone?</span>
                <button
                  onClick={async () => {
                    try {
                      await api.remove(issue._id);
                      onClose();
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                  className="rounded-md bg-rose px-2.5 py-1 font-semibold text-night"
                >
                  Delete
                </button>
                <button autoFocus onClick={() => setConfirmDelete(false)} className="rounded-md border border-edge px-2.5 py-1">
                  Keep
                </button>
              </div>
            ) : (
              <button onClick={() => setConfirmDelete(true)} className="text-xs text-rose/80 hover:text-rose">
                Delete issue
              </button>
            )}
          </div>
        )}
      </motion.aside>
    </>
  );
}
