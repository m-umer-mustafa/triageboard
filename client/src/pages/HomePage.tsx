import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { api, me, type ProjectSummary } from "../lib/api";
import { Logo } from "../components/bits";
import AccountMenu from "../components/AccountMenu";

const keyFrom = (name: string) => {
  const words = name.match(/[A-Za-z][A-Za-z0-9]*/g) ?? [];
  const k = words.length > 1 ? words.map((w) => w[0]).join("") : (words[0] ?? "").slice(0, 3);
  return k.toUpperCase().slice(0, 4);
};

function ProjectCard({ p, i }: { p: ProjectSummary; i: number }) {
  const done = p.issues - p.open;
  return (
    <motion.div layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 * i }}>
      <Link to={`/p/${p._id}`} className="group block h-full rounded-2xl border border-edge bg-panel/80 p-4 transition hover:-translate-y-0.5 hover:border-[#323a52] hover:bg-raised sm:p-5">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-volt/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-volt">{p.key}</span>
          {p.role === "owner" ? <span className="text-[11px] text-dim">Owner</span> : <span className="truncate text-[11px] text-dim">by {p.owner?.name}</span>}
          <span className="ml-auto flex items-center gap-1 text-[11px] text-dim">
            <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="6" cy="5" r="2.6" fill="currentColor" />
              <path d="M1 14c.4-3 2.4-4.6 5-4.6s4.6 1.6 5 4.6z" fill="currentColor" />
            </svg>
            {p.memberCount}
          </span>
        </div>
        <p className="mt-3 break-words text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{p.name}</p>
        <p className="mt-1 text-sm text-dim">
          {p.issues === 0 ? "No issues yet" : `${p.open} open, ${done} done`}
        </p>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-edge">
          <motion.div className="h-full rounded-full bg-mint" initial={{ width: 0 }} animate={{ width: p.issues ? `${(done / p.issues) * 100}%` : 0 }} transition={{ delay: 0.2 + 0.04 * i, duration: 0.6 }} />
        </div>
      </Link>
    </motion.div>
  );
}

export default function HomePage() {
  const navigate = useNavigate();
  const user = me();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [panel, setPanel] = useState<"create" | "join" | null>(null);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.projects().then(setProjects).catch(() => setProjects([]));
  }, []);
  useEffect(() => setError(""), [panel]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const p = await api.createProject(name.trim(), (key || keyFrom(name)).length >= 2 ? key || keyFrom(name) : undefined);
      navigate(`/p/${p._id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  async function join(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const p = await api.join(code);
      navigate(`/p/${p._id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const demo = projects?.find((p) => p.demo);
  const mine = projects?.filter((p) => !p.demo) ?? [];
  const cleanCode = code.toUpperCase().replace(/[^A-Z0-9]/g, "");

  return (
    <div className="min-h-screen">
      <header className="flex items-center gap-3 border-b border-edge px-4 py-3 sm:px-8">
        <Logo />
        <span className="font-semibold">TriageBoard</span>
        <div className="ml-auto">
          <AccountMenu />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-end gap-4">
          <div className="min-w-[min(100%,20rem)] flex-1">
            <p className="font-mono text-xs text-dim">@{user?.username}</p>
            <h1 className="mt-1 text-2xl font-semibold [overflow-wrap:anywhere] sm:text-3xl">Hi {user?.name?.split(" ")[0]}, here are your projects.</h1>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setPanel(panel === "join" ? null : "join")} className={`rounded-lg border px-3.5 py-2 text-sm transition ${panel === "join" ? "border-volt text-fog" : "border-edge text-dim hover:text-fog"}`}>
              Join with a code
            </button>
            <button onClick={() => setPanel(panel === "create" ? null : "create")} className="whitespace-nowrap rounded-lg bg-volt px-3.5 py-2 text-sm font-semibold text-night transition hover:brightness-110 active:scale-95">
              New project
            </button>
          </div>
        </motion.div>

        <AnimatePresence initial={false}>
          {panel && (
            <motion.div key={panel} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              {panel === "create" ? (
                <form onSubmit={create} className="glass mt-5 grid gap-3 rounded-2xl p-4 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-end sm:p-5">
                  <label className="block min-w-0 text-sm">
                    <span className="text-dim">Project name</span>
                    <input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} placeholder="Mobile app launch" className="mt-1.5 w-full rounded-lg border border-edge bg-panel px-3 py-2.5 text-base outline-none focus:border-volt sm:text-sm" />
                  </label>
                  <label className="block text-sm">
                    <span className="text-dim">Issue key</span>
                    <input value={key} onChange={(e) => setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))} placeholder={keyFrom(name) || "MAL"} className="mt-1.5 w-full rounded-lg border border-edge bg-panel px-3 py-2.5 font-mono text-base uppercase outline-none focus:border-volt sm:text-sm" />
                  </label>
                  <button disabled={busy || !name.trim()} className="rounded-lg bg-volt px-4 py-2.5 text-sm font-semibold text-night transition hover:brightness-110 disabled:opacity-40">
                    Create
                  </button>
                  <p className="text-xs text-dim sm:col-span-3">Issues will be numbered {(key || keyFrom(name) || "MAL")}-1, {(key || keyFrom(name) || "MAL")}-2 and so on. You get an invite code to share once it exists.</p>
                  {error && <p className="text-sm text-rose sm:col-span-3">{error}</p>}
                </form>
              ) : (
                <form onSubmit={join} className="glass mt-5 grid gap-3 rounded-2xl p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:p-5">
                  <label className="block min-w-0 text-sm">
                    <span className="text-dim">Invite code from the project owner</span>
                    <input
                      autoFocus
                      value={code}
                      onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 10))}
                      placeholder="K7PM-Q2XR"
                      spellCheck={false}
                      autoCapitalize="characters"
                      className="mt-1.5 w-full rounded-lg border border-edge bg-panel px-3 py-2.5 font-mono text-base tracking-[0.2em] outline-none focus:border-volt sm:text-lg"
                    />
                  </label>
                  <button disabled={busy || cleanCode.length !== 8} className="rounded-lg bg-volt px-4 py-2.5 text-sm font-semibold text-night transition hover:brightness-110 disabled:opacity-40">
                    Join project
                  </button>
                  {error && <p className="text-sm text-rose sm:col-span-2">{error}</p>}
                </form>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {projects === null ? (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="shimmer h-40 rounded-2xl border border-edge" />
            ))}
          </div>
        ) : (
          <>
            {demo && (
              <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="mt-8">
                <Link to={`/p/${demo._id}`} className="group relative block overflow-hidden rounded-2xl border border-volt/30 bg-gradient-to-br from-volt/15 via-panel to-mint/10 p-5 transition hover:border-volt/60 sm:p-6">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                    <div className="min-w-[min(100%,18rem)] flex-1">
                      <span className="rounded-full bg-volt/20 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-volt">Demo</span>
                      <p className="mt-2 text-xl font-semibold">Try it on a real backlog</p>
                      <p className="mt-1 max-w-xl text-sm text-dim">
                        {demo.issues} sample issues already triaged by the model. This copy is yours alone: drag cards, open them, file new bugs and watch the duplicate check.
                      </p>
                    </div>
                    <span className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-volt px-4 py-2 text-sm font-semibold text-night transition group-hover:brightness-110">
                      Open the demo
                      <motion.span animate={{ x: [0, 4, 0] }} transition={{ repeat: Infinity, duration: 1.6 }}>
                        →
                      </motion.span>
                    </span>
                  </div>
                </Link>
              </motion.section>
            )}

            <h2 className="mt-10 text-xs font-semibold uppercase tracking-widest text-dim">Your projects</h2>
            {mine.length === 0 ? (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 rounded-2xl border border-dashed border-edge p-8 text-center">
                <p className="font-semibold">No projects yet</p>
                <p className="mx-auto mt-1 max-w-md text-sm text-dim">Start one for your team and share its invite code, or paste a code someone gave you.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button onClick={() => setPanel("create")} className="rounded-lg bg-volt px-3.5 py-2 text-sm font-semibold text-night">
                    New project
                  </button>
                  <button onClick={() => setPanel("join")} className="rounded-lg border border-edge px-3.5 py-2 text-sm text-dim hover:text-fog">
                    Join with a code
                  </button>
                </div>
              </motion.div>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {mine.map((p, i) => (
                  <ProjectCard key={p._id} p={p} i={i} />
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
