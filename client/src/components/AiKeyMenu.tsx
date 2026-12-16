import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { KEYS_URL, maskKey, useAiKeyForm } from "../lib/aiKey";

/** Header control for turning on Claude with your own Anthropic API key. */
export default function AiKeyMenu({ serverKey }: { serverKey: boolean }) {
  const [open, setOpen] = useState(false);
  const form = useAiKeyForm();
  const ref = useRef<HTMLDivElement>(null);
  const on = Boolean(form.saved) || serverKey;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-2 rounded-lg border border-edge bg-panel px-3 py-1.5 text-sm text-dim transition hover:text-fog"
      >
        <span className="relative flex h-2 w-2">
          {on && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint opacity-60" />}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${on ? "bg-mint" : "bg-dim/60"}`} />
        </span>
        Claude {on ? "on" : "off"}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
            style={{ transformOrigin: "top right" }}
            className="glass absolute right-0 top-11 z-50 w-80 rounded-xl p-4 text-sm shadow-2xl"
          >
            <p className="font-semibold">Claude subtasks</p>
            <p className="mt-1 text-xs leading-relaxed text-dim">
              Add your own Anthropic API key and Claude writes subtasks for each issue. Without a key, TriageBoard still triages, finds duplicates and
              suggests checklists locally.
            </p>

            {form.saved ? (
              <div className="mt-3 flex items-center justify-between rounded-lg border border-edge bg-raised px-3 py-2">
                <span className="font-mono text-xs text-mint">{maskKey(form.saved)}</span>
                <button onClick={form.remove} className="text-xs text-rose hover:underline">
                  Remove
                </button>
              </div>
            ) : (
              <form
                className="mt-3 space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  form.save();
                }}
              >
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="sk-ant-..."
                  value={form.draft}
                  onChange={(e) => form.setDraft(e.target.value)}
                  className="w-full rounded-lg border border-edge bg-raised px-3 py-2 font-mono text-xs outline-none transition focus:border-volt"
                />
                {form.error && <p className="text-xs text-rose">{form.error}</p>}
                <button
                  disabled={!form.draft.trim() || form.checking}
                  className="w-full rounded-lg bg-volt py-2 text-sm font-semibold text-night transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
                >
                  {form.checking ? "Checking key..." : "Check and save"}
                </button>
              </form>
            )}

            <p className="mt-3 text-[11px] leading-relaxed text-dim">
              The key stays in this browser and is sent only to this app's server with AI requests. It is never stored on the server, and usage is billed
              to your Anthropic account.{" "}
              <a href={KEYS_URL} target="_blank" rel="noreferrer" className="text-volt hover:underline">
                Get a key
              </a>
            </p>
            {serverKey && !form.saved && <p className="mt-2 text-[11px] text-mint">This server already has a key, so Claude is on for everyone.</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
