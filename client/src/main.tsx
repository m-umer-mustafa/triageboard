import { StrictMode, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, motion } from "motion/react";
import "./index.css";
import BoardPage from "./pages/BoardPage";
import { me, setMe } from "./lib/api";
import { installAiKeyFetch } from "./lib/aiKey";

installAiKeyFetch();

/** No accounts in this demo: people pick a display name so teammates see who did what. */
function NameGate() {
  const [name, setName] = useState(me());
  const [ready, setReady] = useState(Boolean(me()));
  if (ready) return <BoardPage />;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setMe(name.trim().slice(0, 30));
    setReady(true);
  };
  return (
    <div className="grid min-h-screen place-items-center p-6">
      <motion.form onSubmit={submit} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="glass w-full max-w-sm rounded-2xl p-7">
        <div className="mb-6 flex gap-1.5">
          {["#6e8bff", "#4dd4ac", "#ff5c7a"].map((c, i) => (
            <motion.span key={c} initial={{ height: 6 }} animate={{ height: [34, 22, 12][i] }} transition={{ delay: 0.2 + i * 0.1, type: "spring" }} className="w-3 self-start rounded" style={{ background: c }} />
          ))}
        </div>
        <h1 className="text-2xl font-semibold">Join the board</h1>
        <p className="mt-1 text-sm text-dim">Issues triage themselves here. Pick a name so your teammates see your changes live.</p>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="mt-5 w-full rounded-lg border border-edge bg-panel px-3 py-2.5 outline-none focus:border-volt" />
        <button className="mt-4 w-full rounded-lg bg-volt py-2.5 font-semibold text-night transition hover:brightness-110 active:scale-[0.98]">Open board</button>
      </motion.form>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <NameGate />
    </MotionConfig>
  </StrictMode>,
);
