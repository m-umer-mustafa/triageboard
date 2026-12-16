import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, closestCorners, useDroppable, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ApiError, api, getSocket, me, rankBetween, type Activity, type Board, type Issue, type Member, type Priority } from "../lib/api";
import IssueCard, { CardBody } from "../components/IssueCard";
import NewIssue from "../components/NewIssue";
import IssueDrawer, { type Person } from "../components/IssueDrawer";
import CommandPalette from "../components/CommandPalette";
import AiKeyMenu from "../components/AiKeyMenu";
import AccountMenu from "../components/AccountMenu";
import ProjectPanel from "../components/ProjectPanel";
import { Avatar, LabelChip, Logo, Presence, PRIORITY_META } from "../components/bits";

const COLUMN_DOT: Record<string, string> = { backlog: "#8a91a8", todo: "#5ec8ff", doing: "#ffb547", review: "#c77dff", done: "#4dd4ac" };
const SHORT: Record<string, string> = { backlog: "Backlog", todo: "To do", doing: "Doing", review: "Review", done: "Done" };
// The people already named in the sample backlog, so the demo can still assign to them.
const SAMPLE_PEOPLE = ["Omer", "Ayesha", "Hamza", "Sara"];

function Column({ id, name, count, children }: { id: string; name: string; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${id}`, data: { type: "column", column: id } });
  return (
    <section ref={setNodeRef} className={`flex min-w-0 flex-1 flex-col rounded-2xl border p-2 transition-colors ${isOver ? "border-volt/50 bg-volt/[0.04]" : "border-transparent"}`}>
      <header className="mb-2 hidden items-center gap-2 px-2 py-1 text-sm lg:flex">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLUMN_DOT[id] ?? "#8a91a8" }} />
        <span className="truncate font-semibold">{name}</span>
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
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [board, setBoard] = useState<Board | null>(null);
  const [missing, setMissing] = useState("");
  const [issues, setIssues] = useState<Issue[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [labelColors, setLabelColors] = useState<Record<string, string>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [palette, setPalette] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [serverKey, setServerKey] = useState(false);
  const [filter, setFilter] = useState<{ label?: string; priority?: Priority; mine?: boolean }>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [tab, setTab] = useState(""); // the one column shown on small screens
  const dragging = useRef<string | null>(null);
  const socket = getSocket();
  const user = me();
  // Mouse drags start after a small move; touch drags need a short press, so the page can still scroll.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }));

  const load = useCallback(async () => {
    try {
      const data = await api.board(id);
      setBoard(data.board);
      setIssues(data.issues);
      // Small screens open on the first column that has something in it.
      setTab((t) => t || (data.board.columns.find((c) => data.issues.some((i) => i.column === c.id)) ?? data.board.columns[0]).id);
      setActivity(data.activity);
    } catch (e) {
      setMissing(e instanceof ApiError && e.status === 404 ? "This project does not exist, or you are not a member of it." : (e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    api.meta().then((m) => {
      setLabelColors(m.labels);
      setServerKey(m.serverKey);
    });
    load();
  }, [load]);

  // Join the project's live room (the server checks membership), and rejoin after a reconnect.
  useEffect(() => {
    const join = () => socket.emit("board:join", { board: id });
    join();
    socket.on("connect", join);
    return () => {
      socket.off("connect", join);
      socket.emit("board:leave");
    };
  }, [socket, id]);

  // Live updates from everyone else on the project.
  useEffect(() => {
    const upsert = (i: Issue) => {
      if (dragging.current === i._id) return;
      setIssues((list) => (list.some((x) => x._id === i._id) ? list.map((x) => (x._id === i._id ? i : x)) : [...list, i]));
    };
    const del = (issueId: string) => setIssues((list) => list.filter((x) => x._id !== issueId));
    const act = (a: Activity) => {
      setActivity((list) => [a, ...list].slice(0, 30));
      if (a.actor !== me()?.name) {
        const t = { id: a._id, actor: a.actor, text: a.text };
        setToasts((x) => [...x, t]);
        setTimeout(() => setToasts((x) => x.filter((y) => y.id !== t.id)), 3800);
      }
    };
    const changed = (e?: { removed?: string }) => {
      if (e?.removed && e.removed === me()?._id) navigate("/", { replace: true });
      else load();
    };
    const gone = () => navigate("/", { replace: true });
    socket.on("issue:upsert", upsert);
    socket.on("issue:delete", del);
    socket.on("activity", act);
    socket.on("presence", setMembers);
    socket.on("members:changed", changed);
    socket.on("board:deleted", gone);
    return () => {
      socket.off("issue:upsert", upsert);
      socket.off("issue:delete", del);
      socket.off("activity", act);
      socket.off("presence", setMembers);
      socket.off("members:changed", changed);
      socket.off("board:deleted", gone);
    };
  }, [socket, load, navigate]);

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

  // Assignees are stored as usernames; the sample people in the demo are stored by name.
  const people: Person[] = useMemo(() => {
    const list = (board?.members ?? []).map((m) => ({ id: m.username, name: m.name }));
    return board?.demo ? [...list, ...SAMPLE_PEOPLE.map((n) => ({ id: n, name: n }))] : list;
  }, [board]);
  const nameOf = useCallback((a: string) => people.find((p) => p.id === a)?.name ?? a, [people]);

  const visible = useMemo(
    () => issues.filter((i) => (!filter.label || i.labels.includes(filter.label)) && (!filter.priority || i.priority === filter.priority) && (!filter.mine || i.assignee === user?.username)),
    [issues, filter, user?.username],
  );
  const byColumn = useCallback((col: string) => visible.filter((i) => i.column === col).sort((a, b) => a.rank - b.rank), [visible]);
  const watchersOf = (issueId: string) => members.filter((m) => m.focus === issueId && m.id !== socket.id);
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
    const rankOf = (x?: string) => issues.find((i) => i._id === x)?.rank;
    const rank = rankBetween(rankOf(ordered[idx - 1]), rankOf(ordered[idx + 1]));
    setIssues((list) => list.map((i) => (i._id === issue._id ? { ...i, rank } : i)));
    try {
      await api.update(issue._id, { column: col, rank });
    } catch {
      load();
    }
    dragging.current = null;
  }

  if (missing)
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div>
          <p className="text-lg font-semibold">Project not available</p>
          <p className="mt-1 text-sm text-dim">{missing}</p>
          <Link to="/" className="mt-4 inline-block rounded-lg bg-volt px-4 py-2 text-sm font-semibold text-night">
            Back to your projects
          </Link>
        </div>
      </div>
    );
  if (!board) return <div className="grid min-h-screen place-items-center font-mono text-sm text-dim">Loading project...</div>;
  const open = issues.find((i) => i._id === openId);
  const dragged = issues.find((i) => i._id === dragId);
  const commands = [
    { id: "new", label: "Create new issue", hint: "C", run: () => setCreating(true) },
    ...Object.keys(labelColors).map((l) => ({ id: `f-${l}`, label: `Filter: ${l}`, run: () => setFilter({ label: l }) })),
    { id: "urgent", label: "Filter: urgent and high priority first", run: () => setFilter({ priority: "urgent" }) },
    { id: "mine", label: "Filter: assigned to me", run: () => setFilter({ mine: true }) },
    { id: "clear", label: "Clear filters", run: () => setFilter({}) },
    { id: "share", label: "Share project and invite code", run: () => setSharing(true) },
  ];
  const counts = (["urgent", "high"] as Priority[]).map((p) => [p, issues.filter((i) => i.priority === p && i.column !== "done").length] as const);

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-edge px-3 py-2.5 sm:px-6 sm:py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2 lg:flex-none">
          <Link to="/" className="flex shrink-0 items-center gap-2 rounded-lg py-1 pr-1 hover:opacity-80" aria-label="All projects">
            <Logo />
            <span className="hidden font-semibold md:inline">TriageBoard</span>
          </Link>
          <span className="text-dim">/</span>
          <span className="truncate text-sm font-medium">{board.name}</span>
          {board.demo && <span className="shrink-0 rounded-full bg-volt/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-volt">Demo</span>}
        </div>
        <div className="hidden gap-2 font-mono text-xs 2xl:flex">
          {counts.map(([p, n]) => (
            <button key={p} onClick={() => setFilter({ priority: p })} className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-edge px-2 py-1 hover:bg-white/5">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: PRIORITY_META[p].color }} />
              {n} {p}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 sm:gap-3 lg:order-last">
          <div className="hidden md:block">
            <Presence members={members} myId={socket.id} />
          </div>
          <AccountMenu compact />
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 lg:ml-auto lg:w-auto">
          <button onClick={() => setSharing(true)} aria-label="Share project" className="flex items-center gap-1.5 rounded-lg border border-edge bg-panel px-3 py-1.5 text-sm text-dim transition hover:text-fog">
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="6" cy="5" r="2.6" fill="currentColor" />
              <path d="M1 14c.4-3 2.4-4.6 5-4.6s4.6 1.6 5 4.6z" fill="currentColor" />
              <path d="M12.5 5v5M10 7.5h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <span className="hidden min-[380px]:inline">Share</span>
            <span className="font-mono text-xs">{board.members.length + (board.demo ? 3 : 0)}</span>
          </button>
          <AiKeyMenu serverKey={serverKey} />
          <button onClick={() => setPalette(true)} aria-label="Search issues" className="flex min-w-0 items-center gap-2 rounded-lg border border-edge bg-panel px-3 py-1.5 text-sm text-dim hover:text-fog sm:gap-6">
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
              <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <span className="hidden sm:inline">Search issues</span>
            <kbd className="hidden md:inline">Ctrl K</kbd>
          </button>
          <button onClick={() => setCreating(true)} className="ml-auto whitespace-nowrap rounded-lg bg-volt px-3.5 py-1.5 text-sm font-semibold text-night transition hover:brightness-110 active:scale-95 lg:ml-0">
            New issue
          </button>
        </div>
      </header>

      <AnimatePresence>
        {(filter.label || filter.priority || filter.mine) && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="flex items-center gap-2 overflow-hidden border-b border-edge px-4 py-2 text-xs sm:px-6">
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

      {/* Small screens show one column at a time; pick it here. */}
      <nav className="grid grid-cols-5 gap-1 border-b border-edge px-2 py-2 lg:hidden" aria-label="Columns">
        {board.columns.map((c) => {
          const n = byColumn(c.id).length;
          const on = tab === c.id;
          return (
            <button key={c.id} onClick={() => setTab(c.id)} aria-pressed={on} className={`relative min-w-0 rounded-lg px-1 py-1.5 text-center ${on ? "text-fog" : "text-dim"}`}>
              {on && <motion.span layoutId="col-tab" className="absolute inset-0 rounded-lg border border-edge bg-raised" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <span className="relative flex items-center justify-center gap-1 font-mono text-xs">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: COLUMN_DOT[c.id] ?? "#8a91a8" }} />
                {n}
              </span>
              <span className="relative block truncate text-[11px]">{SHORT[c.id] ?? c.name}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex min-h-0 flex-1">
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}>
          <main className="flex min-w-0 flex-1 gap-2 overflow-y-auto p-3 sm:p-4">
            {board.columns.map((c) => {
              const list = byColumn(c.id);
              return (
                <div key={c.id} className={`min-w-0 flex-1 ${tab === c.id ? "flex" : "hidden"} lg:flex`}>
                  <Column id={c.id} name={c.name} count={list.length}>
                    <SortableContext items={list.map((i) => i._id)} strategy={verticalListSortingStrategy}>
                      {list.map((i) => (
                        <IssueCard key={i._id} issue={i} boardKey={board.key} labelColors={labelColors} watchers={watchersOf(i._id)} nameOf={nameOf} onOpen={() => setOpenId(i._id)} />
                      ))}
                    </SortableContext>
                    {list.length === 0 && <p className="rounded-xl border border-dashed border-edge px-3 py-6 text-center text-xs text-dim">Nothing here yet</p>}
                  </Column>
                </div>
              );
            })}
          </main>
          <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.2)" }}>
            {dragged && (
              <motion.div initial={{ rotate: 0, scale: 1 }} animate={{ rotate: 2.5, scale: 1.04 }} className="shadow-[0_24px_50px_-12px_rgb(0_0_0/0.7)]">
                <CardBody issue={dragged} boardKey={board.key} labelColors={labelColors} nameOf={nameOf} />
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
                  <div className="min-w-0">
                    <p className="break-words leading-snug">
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
        {creating && <NewIssue boardId={board._id} boardKey={board.key} labelColors={labelColors} onClose={() => setCreating(false)} onCreated={(i) => setTab(i.column)} onOpenIssue={(x) => { setCreating(false); setOpenId(x); }} />}
        {open && <IssueDrawer key={open._id} issue={open} board={board} labelColors={labelColors} people={people} nameOf={nameOf} onClose={() => setOpenId(null)} />}
        {palette && <CommandPalette boardId={board._id} boardKey={board.key} commands={commands} onOpenIssue={setOpenId} onClose={() => setPalette(false)} />}
        {sharing && <ProjectPanel board={board} onClose={() => setSharing(false)} onChanged={load} />}
      </AnimatePresence>

      <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 flex w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 flex-col items-center gap-2">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }} className="glass flex max-w-full items-center gap-2 rounded-full px-4 py-2 text-sm shadow-xl">
              <Avatar name={t.actor} size={20} /> <span className="min-w-0 truncate"><b>{t.actor}</b> {t.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
