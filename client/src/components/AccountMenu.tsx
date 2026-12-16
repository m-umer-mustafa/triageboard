import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { me, session } from "../lib/api";
import { Avatar, CopyButton } from "./bits";

/** Who you are, your sign-in key for other devices, and sign out. */
export default function AccountMenu({ compact = false }: { compact?: boolean }) {
  const user = me();
  const [open, setOpen] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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
  useEffect(() => {
    if (!open) {
      setReveal(false);
      setConfirmOut(false);
    }
  }, [open]);

  if (!user) return null;
  const key = session.key();
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Account" className={`flex items-center gap-2 rounded-full border border-edge bg-panel py-1 pl-1 pr-1 text-sm transition hover:border-[#323a52] ${compact ? "" : "sm:pr-3"}`}>
        <Avatar name={user.name} size={26} />
        {!compact && <span className="hidden max-w-[10rem] truncate sm:inline">{user.name}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            style={{ transformOrigin: "top right" }}
            className="glass absolute right-0 top-11 z-50 w-[min(20rem,calc(100vw-2rem))] rounded-xl p-4 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <Avatar name={user.name} size={36} />
              <div className="min-w-0">
                <p className="truncate font-semibold">{user.name}</p>
                <p className="truncate font-mono text-xs text-dim">@{user.username}</p>
              </div>
            </div>
            <div className="mt-4 rounded-lg border border-edge bg-panel p-3">
              <p className="text-xs font-semibold">Sign-in key</p>
              <p className="mt-1 text-xs text-dim">This is your account. Paste it on another device to sign in there. Keep it private.</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-night px-2 py-1 font-mono text-[11px]">{reveal ? key : `${key.slice(0, 8)}${"•".repeat(14)}`}</code>
                <button onClick={() => setReveal((r) => !r)} className="text-xs text-dim hover:text-fog">
                  {reveal ? "Hide" : "Show"}
                </button>
                <CopyButton text={key} />
              </div>
            </div>
            {confirmOut ? (
              <div className="mt-3 rounded-lg border border-rose/40 bg-rose/10 p-3 text-xs">
                <p>Copy your sign-in key first. Without it there is no way back into this account.</p>
                <div className="mt-2 flex gap-2">
                  <button onClick={() => session.clear()} className="rounded-md bg-rose px-2.5 py-1 font-semibold text-night">
                    Sign out
                  </button>
                  <button autoFocus onClick={() => setConfirmOut(false)} className="rounded-md border border-edge px-2.5 py-1">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => setConfirmOut(true)} className="mt-3 text-xs text-rose/80 hover:text-rose">
                Sign out of this browser
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
