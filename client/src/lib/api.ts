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
  author?: string | null;
  ai?: { labels: string[]; priority: string; reason: string };
  subtasks: { text: string; done: boolean }[];
  createdAt: string;
};
export type User = { _id: string; username: string; name: string };
export type Board = {
  _id: string;
  name: string;
  key: string;
  columns: { id: string; name: string }[];
  owner: string;
  members: User[];
  role: "owner" | "member";
  inviteCode?: string;
  demo?: boolean;
};
export type ProjectSummary = {
  _id: string;
  name: string;
  key: string;
  demo?: boolean;
  owner: User;
  role: "owner" | "member";
  memberCount: number;
  issues: number;
  open: number;
  createdAt: string;
};
export type Activity = { _id: string; actor: string; text: string; at: string };
export type Member = { id: string; userId: string; name: string; username: string; color: string; focus: string | null; sample?: boolean };

/** Simulated teammates who keep the private demo project lively. They exist only on demo boards. */
export const DEMO_TEAM = [
  { id: "demo:ayesha", name: "Ayesha" },
  { id: "demo:hamza", name: "Hamza" },
  { id: "demo:sara", name: "Sara" },
];
export type Triage = {
  labels: { label: string; confidence: number }[];
  priority: Priority;
  reason: string;
  duplicates: { id: string; number: number; title: string; column: string; similarity: number }[];
};

/* ---------- the signed-in person, kept in this browser ---------- */

// No email or password. The sign-in key is a long random secret made by the server; this browser
// keeps it, and the person can copy it to open the same account on another device.
const KEY = "tb:key";
const USER = "tb:user";
const listeners = new Set<() => void>();

export const session = {
  key: () => localStorage.getItem(KEY) ?? "",
  user: (): User | null => {
    try {
      return JSON.parse(localStorage.getItem(USER) ?? "null");
    } catch {
      return null;
    }
  },
  set(key: string, user: User) {
    localStorage.setItem(KEY, key);
    localStorage.setItem(USER, JSON.stringify(user));
    localStorage.removeItem("tb:name"); // from the old single-board version
    resetSocket();
    listeners.forEach((l) => l());
  },
  clear() {
    localStorage.removeItem(KEY);
    localStorage.removeItem(USER);
    resetSocket();
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};
export const me = () => session.user();

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function req<T>(url: string, init: RequestInit = {}): Promise<T> {
  const key = session.key();
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(init.headers ?? {}) } });
  if (r.status === 401 && key && !url.startsWith("/api/session")) session.clear();
  if (r.status === 204) return undefined as T;
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(body.error ?? `Request failed (${r.status})`, r.status);
  return body as T;
}
const post = (body?: object): RequestInit => ({ method: "POST", body: body ? JSON.stringify(body) : undefined });

export const api = {
  meta: () => req<{ labels: Record<string, string>; priorities: Priority[]; claude: boolean; serverKey: boolean }>("/api/meta"),
  available: (username: string) => req<{ available: boolean; reason?: string }>(`/api/users/available?username=${encodeURIComponent(username)}`),
  signUp: (name: string, username: string) => req<{ user: User; key: string; demo: string | null }>("/api/users", post({ name, username })),
  signIn: (key: string) => req<{ user: User }>("/api/session", post({ key })),
  me: () => req<{ user: User }>("/api/me"),

  projects: () => req<ProjectSummary[]>("/api/boards"),
  createProject: (name: string, key?: string) => req<{ _id: string }>("/api/boards", post({ name, ...(key ? { key } : {}) })),
  join: (code: string) => req<{ _id: string; name: string }>("/api/boards/join", post({ code })),
  board: (id: string) => req<{ board: Board; issues: Issue[]; activity: Activity[] }>(`/api/boards/${id}`),
  renameProject: (id: string, body: { name?: string; key?: string }) => req<{ name: string; key: string }>(`/api/boards/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteProject: (id: string) => req<void>(`/api/boards/${id}`, { method: "DELETE" }),
  newCode: (id: string) => req<{ inviteCode: string }>(`/api/boards/${id}/invite-code`, post()),
  removeMember: (id: string, userId: string) => req<void>(`/api/boards/${id}/members/${userId}`, { method: "DELETE" }),

  triage: (id: string, title: string, description: string) => req<Triage>(`/api/boards/${id}/triage`, post({ title, description })),
  create: (id: string, body: object) => req<Issue>(`/api/boards/${id}/issues`, post(body)),
  update: (id: string, body: Partial<Issue>) => req<Issue>(`/api/issues/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => req<void>(`/api/issues/${id}`, { method: "DELETE" }),
  subtasks: (id: string) => req<{ subtasks: string[]; source: string }>(`/api/issues/${id}/subtasks/suggest`, post()),
  search: (boardId: string, q: string) => req<(Issue & { score: number })[]>(`/api/boards/${boardId}/search?q=${encodeURIComponent(q)}`),
};

/** The author or the project owner may edit an issue; everyone on the project may move it. */
export const canEdit = (issue: Issue, board: Board) => board.role === "owner" || (Boolean(issue.author) && issue.author === me()?._id);

let socket: Socket | null = null;
function resetSocket() {
  socket?.disconnect();
  socket = null;
}
export const getSocket = () => (socket ??= io({ transports: ["websocket"], auth: { key: session.key() } }));

export function rankBetween(before?: number, after?: number) {
  if (before == null && after == null) return 1000;
  if (before == null) return after! - 1000;
  if (after == null) return before + 1000;
  return (before + after) / 2;
}
