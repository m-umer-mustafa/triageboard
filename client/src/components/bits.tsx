import { useState } from "react";
import { motion } from "motion/react";
import type { Member, Priority } from "../lib/api";

export const PRIORITY_META: Record<Priority, { label: string; color: string; bars: number }> = {
  urgent: { label: "Urgent", color: "#ff3b5c", bars: 4 },
  high: { label: "High", color: "#ffb547", bars: 3 },
  medium: { label: "Medium", color: "#6e8bff", bars: 2 },
  low: { label: "Low", color: "#8a91a8", bars: 1 },
};

export function PriorityIcon({ p, size = 14 }: { p: Priority; size?: number }) {
  const m = PRIORITY_META[p];
  if (p === "urgent")
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-label="Urgent priority">
        <rect width="16" height="16" rx="4" fill={m.color} />
        <rect x="7" y="3.5" width="2" height="6" rx="1" fill="#0b0d14" />
        <circle cx="8" cy="12" r="1.2" fill="#0b0d14" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-label={`${m.label} priority`}>
      {[0, 1, 2].map((i) => (
        <rect key={i} x={1.5 + i * 5} y={10 - i * 3.5} width="3.4" height={4 + i * 3.5} rx="1" fill={i < m.bars ? m.color : "#2b3246"} />
      ))}
    </svg>
  );
}

export function LabelChip({ name, color, ghost }: { name: string; color: string; ghost?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-[1px] text-[11px] font-medium ${ghost ? "border-dashed" : ""}`}
      style={{ borderColor: `${color}55`, color: ghost ? color : "#e6e8f0", background: ghost ? "transparent" : `${color}1f` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {name}
    </span>
  );
}

const COLORS = ["#6e8bff", "#ff5c7a", "#4dd4ac", "#ffb547", "#c77dff", "#5ec8ff"];
export const colorFor = (name: string) => COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

export function Avatar({ name, size = 22, color, ring }: { name: string; size?: number; color?: string; ring?: boolean }) {
  const c = color ?? colorFor(name);
  return (
    <span
      title={name}
      className={`grid shrink-0 place-items-center rounded-full font-semibold text-night ${ring ? "ring-2 ring-night" : ""}`}
      style={{ width: size, height: size, background: c, fontSize: size * 0.45 }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Presence({ members, myId }: { members: Member[]; myId?: string }) {
  return (
    <div className="flex items-center -space-x-1.5">
      {members.map((m) => (
        <motion.span key={m.id} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="relative">
          <Avatar name={m.name} color={m.color} size={26} ring />
          {m.id === myId && <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-night bg-mint" />}
        </motion.span>
      ))}
    </div>
  );
}

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="12" y="14" width="11" height="36" rx="3" fill="#6e8bff" />
      <rect x="27" y="14" width="11" height="24" rx="3" fill="#4dd4ac" />
      <rect x="42" y="14" width="11" height="14" rx="3" fill="#ff5c7a" />
    </svg>
  );
}

/** Copies text and briefly says so. */
export function CopyButton({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          /* clipboard blocked: the text is still on screen to copy by hand */
        }
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
      className={`rounded-lg border border-edge px-2.5 py-1 text-xs text-dim transition hover:text-fog ${className}`}
    >
      {done ? "Copied" : label}
    </button>
  );
}