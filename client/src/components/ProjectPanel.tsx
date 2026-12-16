import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { DEMO_TEAM, api, me, type Board } from "../lib/api";
import { Avatar, CopyButton } from "./bits";

type Props = { board: Board; onClose: () => void; onChanged: () => void };

const pretty = (code?: string) => (code ? `${code.slice(0, 4)}-${code.slice(4)}` : "");

/** Invite code, people on the project, and (for the owner) rename and delete. */
export default function ProjectPanel({ board, onClose, onChanged }: Props) {
  const navigate = useNavigate();
  const owner = board.role === "owner";
  const myId = me()?._id;
  const [code, setCode] = useState(board.inviteCode);
  const [name, setName] = useState(board.name);
  const [confirm, setConfirm] = useState<"delete" | "leave" | "code" | `remove:${string}` | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => setCode(board.inviteCode), [board.inviteCode]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }
  const rename = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() && name.trim() !== board.name) run(async () => {
      await api.renameProject(board._id, { name: name.trim() });
      onChanged();
    });
  };

  return (
    <>
      <motion.div className="fixed inset-0 z-30 bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside
        role="dialog"
        aria-label="Project settings"
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 38 }}
        className="glass fixed inset-y-0 right-0 z-40 flex w-[min(420px,100vw)] flex-col overflow-y-auto border-y-0 border-r-0 p-5 sm:p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <p className="text-sm font-semibold">Share and settings</p>
          <button onClick={onClose} className="rounded px-2 py-1 font-mono text-xs text-dim hover:bg-white/5" aria-label="Close">
            Esc
          </button>
        </div>

        {board.demo ? (
          <section className="rounded-2xl border border-volt/30 bg-volt/[0.07] p-4 text-sm">
            <p className="font-semibold">This demo is private to you</p>
            <p className="mt-1 text-dim">
              It has no invite code, so nobody else can join it. Ayesha, Hamza and Sara are sample teammates: they show how the board looks when other people open and move cards. To work with real people, create a project from your home page and share its code.
            </p>
            <button onClick={() => navigate("/")} className="mt-3 rounded-lg bg-volt px-3 py-1.5 text-xs font-semibold text-night">
              Create a real project
            </button>
          </section>
        ) : owner ? (
          <section className="rounded-2xl border border-volt/30 bg-volt/[0.07] p-4">
            <p className="text-sm font-semibold">Invite code</p>
            <p className="mt-1 text-xs text-dim">Send this to a teammate. They choose "Join with a code" on their home page.</p>
            <motion.p key={code} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-3 select-all break-all font-mono text-2xl font-semibold tracking-[0.18em] sm:text-3xl">
              {pretty(code)}
            </motion.p>
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyButton text={pretty(code)} label="Copy code" />
              {confirm === "code" ? (
                <span className="flex items-center gap-2 text-xs">
                  The old code stops working.
                  <button disabled={busy} onClick={() => run(async () => setCode((await api.newCode(board._id)).inviteCode))} className="rounded-md bg-volt px-2 py-1 font-semibold text-night">
                    Make new code
                  </button>
                  <button onClick={() => setConfirm(null)} className="text-dim hover:text-fog">
                    Cancel
                  </button>
                </span>
              ) : (
                <button onClick={() => setConfirm("code")} className="rounded-lg px-2.5 py-1 text-xs text-dim hover:text-fog">
                  New code
                </button>
              )}
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-edge bg-panel p-4 text-sm text-dim">
            Only the owner can share the invite code for this project. Ask them if someone else should join.
          </section>
        )}

        <section className="mt-6">
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-dim">People ({board.members.length + (board.demo ? DEMO_TEAM.length : 0)})</p>
          <ul className="space-y-1">
            <AnimatePresence initial={false}>
              {board.members.map((m) => {
                const isOwner = m._id === board.owner;
                return (
                  <motion.li key={m._id} layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/[0.03]">
                    <Avatar name={m.name} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">
                        {m.name} {m._id === myId && <span className="text-dim">(you)</span>}
                      </p>
                      <p className="truncate font-mono text-[11px] text-dim">@{m.username}</p>
                    </div>
                    {isOwner ? (
                      <span className="rounded-full bg-volt/15 px-2 py-0.5 text-[11px] text-volt">Owner</span>
                    ) : owner ? (
                      confirm === `remove:${m._id}` ? (
                        <span className="flex gap-1.5 text-xs">
                          <button disabled={busy} onClick={() => run(async () => { await api.removeMember(board._id, m._id); onChanged(); })} className="rounded-md bg-rose px-2 py-1 font-semibold text-night">
                            Remove
                          </button>
                          <button onClick={() => setConfirm(null)} className="px-1 text-dim">
                            Keep
                          </button>
                        </span>
                      ) : (
                        <button onClick={() => setConfirm(`remove:${m._id}`)} className="text-xs text-dim hover:text-rose">
                          Remove
                        </button>
                      )
                    ) : null}
                  </motion.li>
                );
              })}
              {board.demo &&
                DEMO_TEAM.map((m) => (
                  <motion.li key={m.id} layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3 rounded-lg px-2 py-2">
                    <Avatar name={m.name} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{m.name}</p>
                      <p className="truncate font-mono text-[11px] text-dim">sample teammate</p>
                    </div>
                    <span className="rounded-full border border-edge px-2 py-0.5 text-[11px] text-dim">Sample</span>
                  </motion.li>
                ))}
            </AnimatePresence>
          </ul>
          <p className="mt-3 text-xs text-dim">Everyone here can add issues and move any card. Only the person who filed an issue, or the owner, can edit or delete it.</p>
        </section>

        {owner && (
          <form onSubmit={rename} className="mt-6">
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-dim">Project name</p>
            <div className="flex gap-2">
              <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} className="min-w-0 flex-1 rounded-lg border border-edge bg-panel px-3 py-2 text-base outline-none focus:border-volt sm:text-sm" />
              <button disabled={busy || !name.trim() || name.trim() === board.name} className="rounded-lg border border-edge px-3 text-sm disabled:opacity-40">
                Save
              </button>
            </div>
          </form>
        )}

        {error && <p className="mt-4 text-sm text-rose">{error}</p>}

        <div className="mt-auto pt-8">
          {owner ? (
            confirm === "delete" ? (
              <div className="rounded-xl border border-rose/40 bg-rose/10 p-3 text-sm">
                <p>Delete {board.name} and all its issues for everyone? This cannot be undone.</p>
                <div className="mt-2 flex gap-2">
                  <button disabled={busy} onClick={() => run(async () => { await api.deleteProject(board._id); navigate("/", { replace: true }); })} className="rounded-md bg-rose px-3 py-1.5 font-semibold text-night">
                    Delete project
                  </button>
                  <button autoFocus onClick={() => setConfirm(null)} className="rounded-md border border-edge px-3 py-1.5">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => setConfirm("delete")} className="text-xs text-rose/80 hover:text-rose">
                Delete project
              </button>
            )
          ) : confirm === "leave" ? (
            <div className="rounded-xl border border-rose/40 bg-rose/10 p-3 text-sm">
              <p>Leave {board.name}? You will need a new invite code to come back.</p>
              <div className="mt-2 flex gap-2">
                <button disabled={busy} onClick={() => run(async () => { await api.removeMember(board._id, myId!); navigate("/", { replace: true }); })} className="rounded-md bg-rose px-3 py-1.5 font-semibold text-night">
                  Leave
                </button>
                <button autoFocus onClick={() => setConfirm(null)} className="rounded-md border border-edge px-3 py-1.5">
                  Stay
                </button>
              </div>
            </div>
          ) : (
            <button onClick={() => setConfirm("leave")} className="text-xs text-rose/80 hover:text-rose">
              Leave project
            </button>
          )}
        </div>
      </motion.aside>
    </>
  );
}
