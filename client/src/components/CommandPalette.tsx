import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { api, type Issue } from "../lib/api";
import { PriorityIcon } from "./bits";

type Command = { id: string; label: string; hint?: string; run: () => void };
type Props = { boardId: string; boardKey: string; commands: Command[]; onOpenIssue: (id: string) => void; onClose: () => void };

/** ⌘K: commands plus semantic search over issues (meaning, not just keywords). */
export default function CommandPalette({ boardId, boardKey, commands, onOpenIssue, onClose }: Props) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<(Issue & { score: number })[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (q.trim().length < 2) return setHits([]);
    const t = setTimeout(() => api.search(boardId, q).then(setHits), 180);
    return () => clearTimeout(t);
  }, [q, boardId]);

  const items = useMemo(() => {
    const cmds = commands.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()));
    return [
      ...hits.map((h) => ({ kind: "issue" as const, id: h._id, issue: h, run: () => onOpenIssue(h._id) })),
      ...cmds.map((c) => ({ kind: "cmd" as const, id: c.id, cmd: c, run: c.run })),
    ];
  }, [hits, commands, q, onOpenIssue]);

  useEffect(() => setActive(0), [q, hits.length]);

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter" && items[active]) {
      items[active].run();
      onClose();
    } else if (e.key === "Escape") onClose();
  }

  return (
    <motion.div className="fixed inset-0 z-50 flex justify-center bg-black/50 pt-[14vh] backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: -10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 500, damping: 34 }}
        onMouseDown={(e) => e.stopPropagation()}
        className="glass h-fit w-[min(640px,92vw)] overflow-hidden rounded-2xl shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-edge px-4">
          <svg viewBox="0 0 20 20" className="h-4 w-4 text-dim" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="9" cy="9" r="6" />
            <path d="M14 14l4 4" strokeLinecap="round" />
          </svg>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search issues by meaning, or type a command..." className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-dim" />
          <kbd>Esc</kbd>
        </div>
        <ul className="max-h-[52vh] overflow-y-auto p-2">
          {hits.length > 0 && <li className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-widest text-dim">Issues</li>}
          {items.map((it, i) => {
            const firstCmd = it.kind === "cmd" && (i === 0 || items[i - 1].kind === "issue");
            return (
              <li key={it.id}>
                {firstCmd && <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-widest text-dim">Commands</p>}
                <button
                  onMouseEnter={() => setActive(i)}
                  onClick={() => {
                    it.run();
                    onClose();
                  }}
                  className="relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm"
                >
                  {active === i && <motion.span layoutId="palette-active" className="absolute inset-0 rounded-lg bg-white/[0.06]" transition={{ type: "spring", stiffness: 600, damping: 40 }} />}
                  {it.kind === "issue" ? (
                    <>
                      <span className="relative">
                        <PriorityIcon p={it.issue.priority} />
                      </span>
                      <span className="relative font-mono text-xs text-dim">
                        {boardKey}-{it.issue.number}
                      </span>
                      <span className="relative flex-1 truncate">{it.issue.title}</span>
                      <span className="relative font-mono text-[10px] text-dim">{Math.round(Math.min(1, it.issue.score) * 100)}% match</span>
                    </>
                  ) : (
                    <>
                      <span className="relative flex-1">{it.cmd.label}</span>
                      {it.cmd.hint && <kbd className="relative">{it.cmd.hint}</kbd>}
                    </>
                  )}
                </button>
              </li>
            );
          })}
          {!items.length && <li className="px-3 py-6 text-center text-sm text-dim">No matches.</li>}
        </ul>
      </motion.div>
    </motion.div>
  );
}
