import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { DndContext, DragOverlay, PointerSensor, closestCorners, useDroppable, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { api, getSocket, me, rankBetween, type Activity, type Board, type Issue, type Member, type Priority } from "../lib/api";
import IssueCard, { CardBody } from "../components/IssueCard";
import NewIssue from "../components/NewIssue";
import IssueDrawer from "../components/IssueDrawer";
import CommandPalette from "../components/CommandPalette";
import AiKeyMenu from "../components/AiKeyMenu";
import { Avatar, LabelChip, Presence, PRIORITY_META } from "../components/bits";

const COLUMN_DOT: Record<string, string> = { backlog: "#8a91a8", todo: "#5ec8ff", doing: "#ffb547", review: "#c77dff", done: "#4dd4ac" };

function Column({ id, name, count, children }: { id: string; name: string; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${id}`, data: { type: "column", column: id } });
  return (
    <section ref={setNodeRef} className={`flex w-[252px] shrink-0 flex-col rounded-2xl border p-2 transition-colors ${isOver ? "border-volt/50 bg-volt/[0.04]" : "border-transparent"}`}>
      <header className="mb-2 flex items-center gap-2 px-2 py-1 text-sm">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLUMN_DOT[id] ?? "#8a91a8" }} />
        <span className="font-semibold">{name}</span>
        <motion.span key={count} initial={{ scale: 1.4, color: "#6e8bff" }} animate={{ scale: 1, color: "#8a91a8" }} className="font-mono text-xs">
          {count}
        </motion.span>
      </header>
      <div className="flex min-h-24 flex-1 flex-col gap-2">{children}</div>
    </section>
  );
}

type Toast = { id: string; actor: string; text: string };

export default function BoardPage() {
  const [board, setBoard] = useState<Board | null>(null);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [labelColors, setLabelColors] = useState<Record<string, string>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [palette, setPalette] = useState(false);
  const [serverKey, setServerKey] = useState(false);
  const [filter, setFilter] = useState<{ label?: string; priority?: Priority; mine?: boolean }>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dragging = useRef<string | null>(null);
  const socket = getSocket();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  useEffect(() => {
    api.meta().then((m) => {
      setLabelColors(m.labels);
      setServerKey(m.serverKey);
    });
    api.boards().then(async ([b]) => {
      const data = await api.board(b._id);
      setBoard(data.board);
      setIssues(data.issues);
      setActivity(data.activity);
      socket.emit("board:join", { board: b._id, name: me() });
    });
  }, [socket]);

  // Live updates from everyone else on the board.
  useEffect(() => {
    const upsert = (i: Issue) => {
      if (dragging.current === i._id) return;
      setIssues((list) => (list.some((x) => x._id === i._id) ? list.map((x) => (x._id === i._id ? i : x)) : [...list, i]));
    };
    const del = (id: string) => setIssues((list) => list.filter((x) => x._id !== id));
    const act = (a: Activity) => {
      setActivity((list) => [a, ...list].slice(0, 30));
      if (a.actor !== me()) {
        const t = { id: a._id, actor: a.actor, text: a.text };
        setToasts((x) => [...x, t]);
        setTimeout(() => setToasts((x) => x.filter((y) => y.id !== t.id)), 3800);
      }
    };
    socket.on("issue:upsert", upsert);
    socket.on("issue:delete", del);
    socket.on("activity", act);
    socket.on("presence", setMembers);
    return () => {
      socket.off("issue:upsert", upsert);
      socket.off("issue:delete", del);
      socket.off("activity", act);
      socket.off("presence", setMembers);
    };
  }, [socket]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === "c" && !e.metaKey && !e.ctrlKey && !(e.target as HTMLElement).closest("input,textarea")) {
        setCreating(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    socket.emit("focus", openId);
  }, [openId, socket]);

  const visible = useMemo(
    () => issues.filter((i) => (!filter.label || i.labels.includes(filter.label)) && (!filter.priority || i.priority === filter.priority) && (!filter.mine || i.assignee === me())),
    [issues, filter],
  );
  const byColumn = useCallback((col: string) => visible.filter((i) => i.column === col).sort((a, b) => a.rank - b.rank), [visible]);
  const watchersOf = (id: string) => members.filter((m) => m.focus === id && m.id !== socket.id);
  const columnOf = (overId: string) => (overId.startsWith("col:") ? overId.slice(4) : issues.find((i) => i._id === overId)?.column);

  function onDragStart(e: DragStartEvent) {
    setDragId(String(e.active.id));
    dragging.current = String(e.active.id);
    socket.emit("focus", e.active.id);
  }
  function onDragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    const target = columnOf(String(over.id));
    const issue = issues.find((i) => i._id === active.id);
    if (!target || !issue || issue.column === target) return;
    const overIssue = issues.find((i) => i._id === over.id);
    const last = byColumn(target).at(-1);
    setIssues((list) => list.map((i) => (i._id === issue._id ? { ...i, column: target, rank: overIssue ? overIssue.rank - 0.5 : (last?.rank ?? 0) + 1000 } : i)));
  }
  async function onDragEnd({ active, over }: DragEndEvent) {
    setDragId(null);
    socket.emit("focus", openId);
    const issue = issues.find((i) => i._id === active.id);
    if (!over || !issue) {
      dragging.current = null;
      return;
    }
    const col = issue.column;
    const ids = byColumn(col).map((i) => i._id);
    const from = ids.indexOf(issue._id);
    const to = over.id === active.id || String(over.id).startsWith("col:") ? from : ids.indexOf(String(over.id));
    const ordered = arrayMove(ids, from, to < 0 ? from : to);
    const idx = ordered.indexOf(issue._id);
    const rankOf = (id?: string) => issues.find((i) => i._id === id)?.rank;
    const rank = rankBetween(rankOf(ordered[idx - 1]), rankOf(ordered[idx + 1]));
    setIssues((list) => list.map((i) => (i._id === issue._id ? { ...i, rank } : i)));
    await api.update(issue._id, { column: col, rank });
    dragging.current = null;
  }

  if (!board) return <div className="grid min-h-screen place-items-center font-mono text-sm text-dim">Loading board...</div>;
  const open = issues.find((i) => i._id === openId);
  const dragged = issues.find((i) => i._id === dragId);
  const commands = [
    { id: "new", label: "Create new issue", hint: "C", run: () => setCreating(true) },
    ...Object.keys(labelColors).map((l) => ({ id: `f-${l}`, label: `Filter: ${l}`, run: () => setFilter({ label: l }) })),
    { id: "urgent", label: "Filter: urgent and high priority first", run: () => setFilter({ priority: "urgent" }) },
    { id: "mine", label: "Filter: assigned to me", run: () => setFilter({ mine: true }) },
    { id: "clear", label: "Clear filters", run: () => setFilter({}) },
  ];
  const counts = (["urgent", "high"] as Priority[]).map((p) => [p, issues.filter((i) => i.priority === p && i.column !== "done").length] as const);

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center gap-4 border-b border-edge px-6 py-3">
        <div className="flex items-center gap-2.5">
          <svg width="22" height="22" viewBox="0 0 64 64">
            <rect x="12" y="14" width="11" height="36" rx="3" fill="#6e8bff" />
            <rect x="27" y="14" width="11" height="24" rx="3" fill="#4dd4ac" />
            <rect x="42" y="14" width="11" height="14" rx="3" fill="#ff5c7a" />
          </svg>
          <span className="font-semibold">TriageBoard</span>
          <span className="text-dim">/</span>
          <span className="text-sm">{board.name}</span>
        </div>
        <div className="ml-4 flex gap-3 font-mono text-xs">
          {counts.map(([p, n]) => (
            <button key={p} onClick={() => setFilter({ priority: p })} className="flex items-center gap-1.5 rounded-md border border-edge px-2 py-1 hover:bg-white/5">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: PRIORITY_META[p].color }} />
              {n} {p}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3">
          <Presence members={members} myId={socket.id} />
          <AiKeyMenu serverKey={serverKey} />
          <button onClick={() => setPalette(true)} className="flex items-center gap-6 rounded-lg border border-edge bg-panel px-3 py-1.5 text-sm text-dim hover:text-fog">
            Search issues <kbd>Ctrl K</kbd>
          </button>
          <button onClick={() => setCreating(true)} className="rounded-lg bg-volt px-3.5 py-1.5 text-sm font-semibold text-night transition hover:brightness-110 active:scale-95">
            New issue
          </button>
        </div>
      </header>

      <AnimatePresence>
        {(filter.label || filter.priority || filter.mine) && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="flex items-center gap-2 overflow-hidden border-b border-edge px-6 py-2 text-xs">
            <span className="text-dim">Filtered by</span>
            {filter.label && <LabelChip name={filter.label} color={labelColors[filter.label]} />}
            {filter.priority && <span>{filter.priority} priority</span>}
            {filter.mine && <span>assigned to me</span>}
            <button onClick={() => setFilter({})} className="ml-2 text-volt hover:underline">
              clear
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex min-h-0 flex-1">
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}>
          <main className="flex flex-1 gap-2 overflow-x-auto p-4">
            {board.columns.map((c) => {
              const list = byColumn(c.id);
              return (
                <Column key={c.id} id={c.id} name={c.name} count={list.length}>
                  <SortableContext items={list.map((i) => i._id)} strategy={verticalListSortingStrategy}>
                    {list.map((i) => (
                      <IssueCard key={i._id} issue={i} boardKey={board.key} labelColors={labelColors} watchers={watchersOf(i._id)} onOpen={() => setOpenId(i._id)} />
                    ))}
                  </SortableContext>
                </Column>
              );
            })}
          </main>
          <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.2)" }}>
            {dragged && (
              <motion.div initial={{ rotate: 0, scale: 1 }} animate={{ rotate: 2.5, scale: 1.04 }} className="w-[236px] shadow-[0_24px_50px_-12px_rgb(0_0_0/0.7)]">
                <CardBody issue={dragged} boardKey={board.key} labelColors={labelColors} />
              </motion.div>
            )}
          </DragOverlay>
        </DndContext>

        <aside className="hidden w-64 shrink-0 flex-col border-l border-edge xl:flex">
          <p className="px-5 pb-2 pt-5 text-xs font-semibold uppercase tracking-widest text-dim">Activity</p>
          <ul className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
            <AnimatePresence initial={false}>
              {activity.map((a) => (
                <motion.li key={a._id} layout initial={{ opacity: 0, x: 20, backgroundColor: "rgba(110,139,255,0.15)" }} animate={{ opacity: 1, x: 0, backgroundColor: "rgba(110,139,255,0)" }} transition={{ backgroundColor: { duration: 1.6 } }} className="flex gap-2.5 rounded-lg px-2 py-2 text-[13px]">
                  <Avatar name={a.actor} size={20} />
                  <div>
                    <p className="leading-snug">
                      <b className="font-semibold">{a.actor}</b> <span className="text-fog/80">{a.text}</span>
                    </p>
                    <p className="font-mono text-[10px] text-dim">{new Date(a.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </aside>
      </div>

      <AnimatePresence>
        {creating && <NewIssue boardId={board._id} boardKey={board.key} labelColors={labelColors} onClose={() => setCreating(false)} onOpenIssue={(id) => { setCreating(false); setOpenId(id); }} />}
        {open && <IssueDrawer key={open._id} issue={open} board={board} labelColors={labelColors} onClose={() => setOpenId(null)} />}
        {palette && <CommandPalette boardId={board._id} boardKey={board.key} commands={commands} onOpenIssue={setOpenId} onClose={() => setPalette(false)} />}
      </AnimatePresence>

      <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }} className="glass flex items-center gap-2 rounded-full px-4 py-2 text-sm shadow-xl">
              <Avatar name={t.actor} size={20} /> <b>{t.actor}</b> {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
