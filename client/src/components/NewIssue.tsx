import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api, type Issue, type Priority, type Triage } from "../lib/api";
import { LabelChip, PRIORITY_META, PriorityIcon } from "./bits";

type Props = { boardId: string; boardKey: string; labelColors: Record<string, string>; onClose: () => void; onOpenIssue: (id: string) => void; onCreated?: (issue: Issue) => void };

export default function NewIssue({ boardId, boardKey, labelColors, onClose, onOpenIssue, onCreated }: Props) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [triage, setTriage] = useState<Triage | null>(null);
  const [thinking, setThinking] = useState(false);
  const [labels, setLabels] = useState<string[] | null>(null); // null = follow AI
  const [priority, setPriority] = useState<Priority | null>(null);
  const [saving, setSaving] = useState(false);

  // Re-triage as the user types (debounced).
  useEffect(() => {
    if (title.trim().length < 6) {
      setTriage(null);
      return;
    }
    setThinking(true);
    const t = setTimeout(async () => {
      try {
        setTriage(await api.triage(boardId, title, description));
      } finally {
        setThinking(false);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [title, description, boardId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const chosenLabels = labels ?? triage?.labels.map((l) => l.label) ?? [];
  const chosenPriority = priority ?? triage?.priority ?? "medium";

  async function create() {
    setSaving(true);
    try {
      onCreated?.(await api.create(boardId, { title, description, labels: chosenLabels, priority: chosenPriority }));
      onClose();
    } catch {
      setSaving(false);
    }
  }

  return (
    <motion.div className="fixed inset-0 z-40 grid place-items-start justify-center overflow-y-auto bg-black/55 px-3 pb-6 pt-4 backdrop-blur-sm sm:pt-[10vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 32 }}
        onMouseDown={(e) => e.stopPropagation()}
        className="glass grid w-[min(920px,100%)] overflow-hidden rounded-2xl shadow-2xl md:grid-cols-[minmax(0,1fr)_300px]"
      >
        <div className="min-w-0 p-5 sm:p-6">
          <p className="mb-3 font-mono text-xs text-dim">{boardKey} · New issue</p>
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Issue title" className="w-full min-w-0 bg-transparent text-xl font-semibold outline-none placeholder:text-dim/60" />
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add a description. Bullet points become subtasks." rows={7} className="mt-3 w-full resize-none bg-transparent text-base leading-6 sm:text-sm text-fog/90 outline-none placeholder:text-dim/60" />
          <div className="mt-4 flex items-center justify-between">
            <span className="text-xs text-dim">
              <kbd>Esc</kbd> to close
            </span>
            <button onClick={create} disabled={title.trim().length < 3 || saving} className="rounded-lg bg-volt px-4 py-2 text-sm font-semibold text-night transition hover:brightness-110 active:scale-95 disabled:opacity-40">
              Create issue
            </button>
          </div>
        </div>

        <aside className="relative border-t border-edge bg-panel/70 p-5 md:border-l md:border-t-0">
          <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-dim">
            <span className={`h-2 w-2 rounded-full ${thinking ? "animate-pulse bg-volt" : triage ? "bg-mint" : "bg-edge"}`} /> AI triage
          </div>
          {thinking && <div className="shimmer absolute inset-x-0 top-0 h-0.5" />}
          {!triage ? (
            <p className="text-sm text-dim">Start typing a title. Labels, priority and possible duplicates appear here.</p>
          ) : (
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-xs text-dim">Labels (click to toggle)</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(labelColors).map((l) => {
                    const on = chosenLabels.includes(l);
                    const suggested = triage.labels.find((x) => x.label === l);
                    if (!on && !suggested && labels === null) return null;
                    return (
                      <motion.button key={l} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: on ? 1 : 0.45 }} onClick={() => setLabels(on ? chosenLabels.filter((x) => x !== l) : [...chosenLabels, l])}>
                        <LabelChip name={suggested ? `${l} ${Math.round(suggested.confidence * 100)}%` : l} color={labelColors[l]} ghost={!on} />
                      </motion.button>
                    );
                  })}
                  {labels === null && (
                    <button onClick={() => setLabels(chosenLabels)} className="text-[11px] text-dim underline-offset-2 hover:underline">
                      more
                    </button>
                  )}
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs text-dim">Priority</p>
                <div className="grid grid-cols-4 gap-1">
                  {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
                    <button key={p} onClick={() => setPriority(p)} className={`relative flex flex-col items-center gap-1 rounded-lg py-2 text-[10px] ${chosenPriority === p ? "text-fog" : "text-dim"}`}>
                      {chosenPriority === p && <motion.span layoutId="prio" className="absolute inset-0 rounded-lg border border-edge bg-raised" />}
                      <span className="relative">
                        <PriorityIcon p={p} />
                      </span>
                      <span className="relative">{PRIORITY_META[p].label}</span>
                    </button>
                  ))}
                </div>
                <motion.p key={triage.reason} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-2 text-xs text-dim">
                  Suggested <b className="text-fog">{triage.priority}</b>: {triage.reason}.
                </motion.p>
              </div>
              <AnimatePresence>
                {triage.duplicates.length > 0 && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-xl border border-amber/40 bg-amber/10 p-3">
                    <p className="mb-2 text-xs font-semibold text-amber">Possible duplicate</p>
                    {triage.duplicates.map((d) => (
                      <button key={d.id} onClick={() => onOpenIssue(d.id)} className="block w-full rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/5">
                        <span className="font-mono text-dim">
                          {boardKey}-{d.number}
                        </span>{" "}
                        {d.title}
                        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-edge">
                          <motion.span className="block h-full bg-amber" initial={{ width: 0 }} animate={{ width: `${d.similarity * 100}%` }} />
                        </span>
                        <span className="font-mono text-[10px] text-dim">{Math.round(d.similarity * 100)}% similar</span>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </aside>
      </motion.div>
    </motion.div>
  );
}
