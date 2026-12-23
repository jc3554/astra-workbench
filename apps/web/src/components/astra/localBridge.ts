export interface Task {
  id: string;
  section: string;
  date: string;
  kind: "goal" | "reminder";
  text: string;
  time: string;
  done: boolean;
  source: string;
}
export interface Plan {
  version: 1;
  sections: { id: string; name: string }[];
  blocks: Task[];
}
export interface Session {
  key: string;
  id: string;
  model: string;
  title: string;
  project: string;
  note?: string;
  updated: string;
  runId: string;
  permissions: string;
  status: string;
  pending: number;
  target: { app: string; url: string | null; resume: string } | null;
  git: { branch: string; changed: number; conflicts: number } | null;
  suggestion: { why: string; text: string } | null;
}
export interface Snapshot {
  revision: string;
  time: number;
  plan: Plan;
  rows: Session[];
}
export interface Feed {
  links: {
    name: string;
    status: string;
    tasks?: { text: string; id: string; date: string | null }[];
    hasMore?: boolean;
    recovery?: number | null;
    recoveredAt?: string | null;
    sleep?: number | null;
    sleptAt?: string | null;
  }[];
  lastSync: number;
}
const api = "http://127.0.0.1:47329";
async function localToken() {
  if (location.protocol === "t3code:" || location.protocol === "t3code-dev:") {
    const response = await fetch("/astra-local.json", { cache: "no-store" });
    return ((await response.json()) as { token: string }).token;
  }
  if (location.origin !== api)
    throw Error("Use Astra in the custom desktop frontend or open its local launcher.");
  const key = "astra-bridge";
  if (/^#[a-f0-9]{64}$/.test(location.hash)) {
    sessionStorage.setItem(key, location.hash.slice(1));
    history.replaceState(null, "", location.pathname);
  }
  return sessionStorage.getItem(key);
}
export async function request<T>(path: string, data: unknown = {}): Promise<T> {
  // The per-user launcher can come up a few seconds after Electron. Only retry reads.
  if (location.protocol === "t3code:" && (path === "/state" || path === "/connections")) {
    for (const delay of [300, 600, 1100, 1900, 2500]) {
      try {
        return await post<T>(path, data);
      } catch {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  return post<T>(path, data);
}
async function post<T>(path: string, data: unknown): Promise<T> {
  const token = await localToken();
  if (!token) throw Error("Use the Astra launcher to open this page.");
  const r = await fetch(api + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(path === "/assistant" ? 120000 : 30000),
    redirect: "error",
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result as T;
}
export function dateKey(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function shiftDay(date: string, step: number) {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + step);
  return dateKey(d);
}
export const available = (row: Session) =>
  !row.pending &&
  ["completed", "failed", "cancelled", "canceled", "interrupted"].includes(row.status);
