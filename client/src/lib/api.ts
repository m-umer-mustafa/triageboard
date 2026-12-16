import { io, type Socket } from "socket.io-client";

export type Priority = "urgent" | "high" | "medium" | "low";
export type Issue = {
  _id: string;
  number: number;
  title: string;
  description: string;
  column: string;
  rank: number;
  labels: string[];
  priority: Priority;
  assignee: string | null;
  reporter?: string;
  ai?: { labels: string[]; priority: string; reason: string };
  subtasks: { text: string; done: boolean }[];
  createdAt: string;
};
export type Board = { _id: string; name: string; key: string; columns: { id: string; name: string }[] };
export type Activity = { _id: string; actor: string; text: string; at: string };
export type Member = { id: string; name: string; color: string; focus: string | null };
export type Triage = {
  labels: { label: string; confidence: number }[];
  priority: Priority;
  reason: string;
  duplicates: { id: string; number: number; title: string; column: string; similarity: number }[];
};

export const me = () => localStorage.getItem("tb:name") ?? "";
export const setMe = (n: string) => localStorage.setItem("tb:name", n);

async function req<T>(url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", "x-actor": me(), ...(init.headers ?? {}) } });
  if (r.status === 204) return undefined as T;
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? `Request failed (${r.status})`);
  return body as T;
}

export const api = {
  meta: () => req<{ labels: Record<string, string>; priorities: Priority[]; claude: boolean; serverKey: boolean }>("/api/meta"),
  boards: () => req<Board[]>("/api/boards"),
  board: (id: string) => req<{ board: Board; issues: Issue[]; activity: Activity[] }>(`/api/boards/${id}`),
  triage: (id: string, title: string, description: string) => req<Triage>(`/api/boards/${id}/triage`, { method: "POST", body: JSON.stringify({ title, description }) }),
  create: (id: string, body: object) => req<Issue>(`/api/boards/${id}/issues`, { method: "POST", body: JSON.stringify(body) }),
  update: (id: string, body: Partial<Issue>) => req<Issue>(`/api/issues/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => req<void>(`/api/issues/${id}`, { method: "DELETE" }),
  subtasks: (id: string) => req<{ subtasks: string[]; source: string }>(`/api/issues/${id}/subtasks/suggest`, { method: "POST" }),
  search: (boardId: string, q: string) => req<(Issue & { score: number })[]>(`/api/boards/${boardId}/search?q=${encodeURIComponent(q)}`),
};

let socket: Socket | null = null;
export const getSocket = () => (socket ??= io({ transports: ["websocket"] }));

export function rankBetween(before?: number, after?: number) {
  if (before == null && after == null) return 1000;
  if (before == null) return after! - 1000;
  if (after == null) return before + 1000;
  return (before + after) / 2;
}
