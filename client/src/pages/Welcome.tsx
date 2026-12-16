import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { api, session } from "../lib/api";
import { Logo } from "../components/bits";

const PREVIEW = [
  { col: "To do", color: "#5ec8ff", cards: [["Login fails on Safari", "#ff3b5c", "bug"], ["Export to CSV", "#6e8bff", "feature"]] },
  { col: "In progress", color: "#ffb547", cards: [["Rate limit the API", "#ffb547", "security"]] },
  { col: "Done", color: "#4dd4ac", cards: [["Dark mode", "#8a91a8", "ui"]] },
] as const;

/** A tiny board that triages a card by itself, to show what the app does before sign-up. */
function BoardPreview() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % 4), 1600);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="glass relative w-full overflow-hidden rounded-2xl p-3 sm:p-4" aria-hidden="true">
      <div className="grid grid-cols-3 gap-2">
        {PREVIEW.map((c, ci) => (
          <div key={c.col} className="min-w-0">
            <p className="mb-2 flex items-center gap-1.5 truncate text-[11px] font-semibold text-dim">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c.color }} />
              {c.col}
            </p>
            <div className="space-y-1.5">
              {c.cards.map(([t, p, l]) => (
                <div key={t} className="rounded-lg border border-edge bg-raised p-2">
                  <span className="block h-1 w-5 rounded" style={{ background: p }} />
                  <p className="mt-1.5 text-[11px] leading-snug">{t}</p>
                  <p className="mt-1 font-mono text-[9px] text-dim">{l}</p>
                </div>
              ))}
              {ci === 0 && (
                <motion.div layout className="rounded-lg border border-volt/50 bg-volt/10 p-2">
                  <p className="text-[11px] leading-snug">App crashes when I upload a photo</p>
                  <AnimatePresence>
                    {step >= 1 && (
                      <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-1 font-mono text-[9px] text-rose">
                        bug 92%
                      </motion.p>
                    )}
                    {step >= 2 && (
                      <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="font-mono text-[9px] text-amber">
                        high priority
                      </motion.p>
                    )}
                    {step >= 3 && (
                      <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="font-mono text-[9px] text-dim">
                        similar to #12
                      </motion.p>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const USERNAME = /^[a-z0-9_]{3,20}$/;
const suggestUsername = (name: string) => name.toLowerCase().trim().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "").slice(0, 20);

export default function Welcome() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [touched, setTouched] = useState(false); // stop following the name once they type a username
  const [status, setStatus] = useState<"idle" | "checking" | "free" | "taken" | "invalid">("idle");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"new" | "key">("new");
  const [key, setKey] = useState("");

  useEffect(() => {
    if (!touched) setUsername(suggestUsername(name));
  }, [name, touched]);

  useEffect(() => {
    if (!username) return setStatus("idle");
    if (!USERNAME.test(username)) return setStatus("invalid");
    setStatus("checking");
    const t = setTimeout(async () => {
      try {
        setStatus((await api.available(username)).available ? "free" : "taken");
      } catch {
        setStatus("idle");
      }
    }, 350);
    return () => clearTimeout(t);
  }, [username]);

  async function signUp(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || status === "taken" || status === "invalid") return;
    setBusy(true);
    setError("");
    try {
      const r = await api.signUp(name.trim(), username);
      session.set(r.key, r.user);
      navigate("/", { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function signIn(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api.signIn(key.trim());
      session.set(key.trim(), r.user);
      navigate("/", { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const hint = {
    idle: "3 to 20 letters, numbers or underscores.",
    checking: "Checking...",
    free: "Available",
    taken: "Taken. Try another.",
    invalid: "Only a to z, 0 to 9 and underscores, 3 to 20 long.",
  }[status];

  return (
    <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-4 py-10 sm:px-8 lg:grid-cols-[1.1fr_1fr]">
      <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="min-w-0">
        <div className="flex items-center gap-2.5">
          <Logo size={28} />
          <span className="text-lg font-semibold">TriageBoard</span>
        </div>
        <h1 className="mt-6 text-3xl font-semibold leading-tight sm:text-4xl">An issue board that sorts itself.</h1>
        <p className="mt-3 max-w-lg text-dim">
          Type a bug and it gets a label, a priority and a warning if someone already reported it. Make a project, share its invite code with your team, and watch the board move live.
        </p>
        <div className="mt-8 max-w-lg">
          <BoardPreview />
        </div>
      </motion.section>

      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="glass w-full rounded-2xl p-6 sm:p-7">
        <AnimatePresence mode="wait" initial={false}>
          {mode === "new" ? (
            <motion.form key="new" onSubmit={signUp} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }}>
              <h2 className="text-xl font-semibold">Get started</h2>
              <p className="mt-1 text-sm text-dim">No email and no password. You get a demo project to play with straight away.</p>
              <label className="mt-5 block text-sm">
                <span className="text-dim">Your name</span>
                <input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 30))} placeholder="Ayesha Khan" className="mt-1.5 w-full rounded-lg border border-edge bg-panel px-3 py-2.5 text-base outline-none focus:border-volt sm:text-sm" />
              </label>
              <label className="mt-4 block text-sm">
                <span className="text-dim">Username</span>
                <div className="mt-1.5 flex items-center rounded-lg border border-edge bg-panel focus-within:border-volt">
                  <span className="pl-3 text-dim">@</span>
                  <input
                    value={username}
                    onChange={(e) => {
                      setTouched(true);
                      setUsername(e.target.value.toLowerCase().slice(0, 20));
                    }}
                    placeholder="ayesha_k"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full min-w-0 bg-transparent px-1.5 py-2.5 text-base outline-none sm:text-sm"
                  />
                  <span className={`mr-3 h-2 w-2 shrink-0 rounded-full ${status === "free" ? "bg-mint" : status === "taken" || status === "invalid" ? "bg-rose" : status === "checking" ? "animate-pulse bg-volt" : "bg-edge"}`} />
                </div>
                <span className={`mt-1 block text-xs ${status === "free" ? "text-mint" : status === "taken" || status === "invalid" ? "text-rose" : "text-dim"}`}>{hint}</span>
              </label>
              {error && <p className="mt-3 text-sm text-rose">{error}</p>}
              <button disabled={busy || !name.trim() || status !== "free"} className="mt-5 w-full rounded-lg bg-volt py-2.5 font-semibold text-night transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40">
                {busy ? "Setting up your demo..." : "Create my account"}
              </button>
              <button type="button" onClick={() => { setMode("key"); setError(""); }} className="mt-4 w-full text-center text-xs text-dim hover:text-fog">
                Already have an account? Use your sign-in key
              </button>
            </motion.form>
          ) : (
            <motion.form key="key" onSubmit={signIn} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }}>
              <h2 className="text-xl font-semibold">Welcome back</h2>
              <p className="mt-1 text-sm text-dim">Paste the sign-in key you copied from your other browser. It starts with tbk_.</p>
              <input autoFocus value={key} onChange={(e) => setKey(e.target.value)} placeholder="tbk_..." spellCheck={false} className="mt-5 w-full rounded-lg border border-edge bg-panel px-3 py-2.5 font-mono text-base outline-none focus:border-volt sm:text-sm" />
              {error && <p className="mt-3 text-sm text-rose">{error}</p>}
              <button disabled={busy || key.trim().length < 20} className="mt-5 w-full rounded-lg bg-volt py-2.5 font-semibold text-night transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40">
                Sign in
              </button>
              <button type="button" onClick={() => { setMode("new"); setError(""); }} className="mt-4 w-full text-center text-xs text-dim hover:text-fog">
                New here? Create an account
              </button>
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
