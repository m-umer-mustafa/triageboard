import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { motion } from "motion/react";
import type { Issue, Member } from "../lib/api";
import { Avatar, LabelChip, PriorityIcon } from "./bits";

type Props = { issue: Issue; boardKey: string; labelColors: Record<string, string>; watchers: Member[]; onOpen: () => void; overlay?: boolean; nameOf?: (a: string) => string };

export function CardBody({ issue, boardKey, labelColors, watchers = [], nameOf = (a) => a }: Omit<Props, "onOpen" | "overlay" | "watchers"> & { watchers?: Member[] }) {
  const done = issue.subtasks.filter((s) => s.done).length;
  const ring = watchers[0]?.color;
  return (
    <div
      className="relative rounded-xl border border-edge bg-raised p-3 shadow-[0_1px_0_rgb(255_255_255/0.04)_inset] transition-colors hover:border-[#323a52]"
      style={ring ? { boxShadow: `0 0 0 1.5px ${ring}, 0 0 18px -4px ${ring}` } : undefined}
    >
      {ring && (
        <span className="absolute -top-2 right-2 rounded-full px-1.5 text-[10px] font-semibold text-night" style={{ background: ring }}>
          {watchers[0].name}
        </span>
      )}
      <div className="mb-1.5 flex items-center gap-2 font-mono text-[11px] text-dim">
        <PriorityIcon p={issue.priority} />
        {boardKey}-{issue.number}
        {issue.assignee && (
          <span className="ml-auto">
            <Avatar name={nameOf(issue.assignee)} size={20} />
          </span>
        )}
      </div>
      <p className="break-words text-[13.5px] font-medium leading-snug [overflow-wrap:anywhere]">{issue.title}</p>
      {(issue.labels.length > 0 || issue.subtasks.length > 0) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {issue.labels.map((l) => (
            <LabelChip key={l} name={l} color={labelColors[l] ?? "#8a91a8"} />
          ))}
          {issue.subtasks.length > 0 && (
            <span className="ml-auto font-mono text-[10px] text-dim">
              {done}/{issue.subtasks.length}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default function IssueCard(props: Props) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: props.issue._id, data: { type: "issue" } });
  return (
    <motion.div
      layout="position"
      layoutId={props.issue._id}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: isDragging ? 0.35 : 1, y: 0 }}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={props.onOpen}
      className="cursor-grab touch-manipulation select-none active:cursor-grabbing"
    >
      <CardBody {...props} />
    </motion.div>
  );
}
